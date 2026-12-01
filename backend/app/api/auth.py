import re

from sqlalchemy.exc import IntegrityError
from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import create_access_token, current_user

from ..extensions import db
from ..models import ROLES, STAFF_ROLES, Company, User, utcnow
from ..services.audit import audit
from .common import AUTHENTICATED, client_ip, company_id, err, qint, rate_limited, roles, scope_company

bp = Blueprint("auth", __name__)

_DUMMY = User(name="-", email="-")
_DUMMY.set_password("timing-equaliser-not-a-real-account")


@bp.post("/auth/login")
def login():
    body = request.get_json(silent=True) or {}
    email = (body.get("email") or "").strip().lower()
    if rate_limited("login", f"{client_ip()}|{email}", current_app.config["RATE_LIMIT_LOGIN"]):
        return err("Too many sign-in attempts. Wait a few minutes and try again.", 429)
    user = User.query.filter(db.func.lower(User.email) == email).first()
    if user is None:
        _DUMMY.check_password(body.get("password") or "")  # equal timing for unknown emails (no enumeration)
    if not user or not user.check_password(body.get("password") or ""):
        audit("auth.failed", "user", user.user_id if user else None, None, email=email)
        return err("Invalid email or password", 401)
    if not user.is_active:
        return err("This account has been deactivated. Contact your System Administrator.", 403)
    if user.is_staff and (user.company is None or user.company.status == "suspended"):
        return err("Your company account is suspended. Contact the platform administrator.", 403)
    user.last_login = utcnow()
    db.session.commit()
    audit("auth.login", "user", user.user_id, user.user_id)
    token = create_access_token(identity=str(user.user_id), additional_claims={"role": user.role})
    return jsonify(access_token=token, user=user.to_dict(), home=home_for(user))


def home_for(user: User) -> str:
    return {"candidate": "/me", "admin": "/admin/companies"}.get(user.role, "/analytics")


# ---------------- v2: self-registration, email verification, password reset ----------------
EMAIL_RE = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


def _email_taken(email: str) -> bool:
    return User.query.filter(db.func.lower(User.email) == email).first() is not None


def _session(user: User, status: int = 200):
    token = create_access_token(identity=str(user.user_id), additional_claims={"role": user.role})
    return jsonify(access_token=token, user=user.to_dict(), home=home_for(user)), status


def _send_verification(user: User):
    from ..services import tokens
    from ..services.notify import send_email_to_user
    link = f"{current_app.config['APP_BASE_URL']}/verify-email?token={tokens.make('verify', user)}"
    send_email_to_user(user, "Verify your email for LIRES",
                       f"Hello {user.name},\nPlease confirm your email address to finish setting up your LIRES "
                       f"account. The link is valid for {current_app.config['VERIFY_TTL_H']} hours.", link)


def _account_fields(b) -> tuple[str, str, str, str | None]:
    name = (b.get("name") or "").strip()[:120]
    email = (b.get("email") or "").strip().lower()[:160]
    pw = b.get("password") or ""
    if len(name) < 2 or not EMAIL_RE.fullmatch(email):
        return name, email, pw, "Please provide your full name and a valid email address"
    if len(pw) < 8:
        return name, email, pw, "Password must be at least 8 characters"
    return name, email, pw, None


@bp.post("/auth/register/candidate")
def register_candidate():
    """Candidate sign-up with CV. The CV is stored and its text extracted — the AI is NOT called here."""
    if rate_limited("register", client_ip(), current_app.config["RATE_LIMIT_REGISTER"]):
        return err("Too many sign-ups from this connection. Please try again later.", 429)
    f = request.form
    name, email, pw, problem = _account_fields(f)
    if problem:
        return err(problem)
    if f.get("consent") not in ("true", "1", "on", "yes"):
        return err("Consent to data processing is required (PDPL)")
    if _email_taken(email):
        return err("An account with this email already exists", 409)
    from ..models import Candidate
    from ..services.cv import store_cv
    from ..services.storage import delete_file
    u = User(name=name, email=email, role="candidate", phone=(f.get("phone") or "")[:60] or None)
    u.set_password(pw)
    cand = Candidate(name=name, email=email, phone=u.phone, consent=True, cv_version=0)
    try:
        db.session.add(u)
        db.session.flush()
        cand.user_id = u.user_id
        db.session.add(cand)
        problem = store_cv(cand, request.files.get("file"))
        if problem:
            db.session.rollback()
            return err(problem)
        db.session.commit()
    except IntegrityError:  # a simultaneous sign-up with the same email saved first
        db.session.rollback()
        delete_file(cand.resume_path, cand.storage_object)
        return err("An account with this email already exists", 409)
    except Exception:
        db.session.rollback()
        delete_file(cand.resume_path, cand.storage_object)
        raise
    audit("account.registered", "user", u.user_id, u.user_id, role="candidate")
    _send_verification(u)
    return _session(u, 201)


@bp.post("/auth/register/company")
def register_company():
    if rate_limited("register", client_ip(), current_app.config["RATE_LIMIT_REGISTER"]):
        return err("Too many sign-ups from this connection. Please try again later.", 429)
    b = request.get_json(silent=True) or {}
    name, email, pw, problem = _account_fields(b)
    if problem:
        return err(problem)
    cname = (b.get("company_name") or "").strip()[:160]
    if len(cname) < 2:
        return err("Please provide your company name")
    website = (b.get("website") or "").strip()[:255]
    if website and not website.startswith(("http://", "https://")):
        return err("Website must start with http:// or https://")
    if _email_taken(email):
        return err("An account with this email already exists", 409)
    if Company.query.filter(db.func.lower(Company.name) == cname.lower()).first():
        return err("A company with this name is already registered", 409)
    company = Company(name=cname, status="pending", website=website or None,
                      **{k: (str(b.get(k) or "").strip()[:n] or None) for k, n in
                         (("industry", 120), ("location", 120), ("size", 40))},
                      description=(str(b.get("description") or "")[:4000] or None))
    db.session.add(company)
    db.session.flush()
    u = User(name=name, email=email, role="manager", company_id=company.company_id,
             title=(b.get("title") or "")[:120] or None)
    u.set_password(pw)
    db.session.add(u)
    try:
        db.session.commit()
    except IntegrityError:  # a simultaneous sign-up took the same email or company name first
        db.session.rollback()
        return err("An account with this email or a company with this name already exists", 409)
    audit("company.registered", "company", company.company_id, u.user_id, name=cname)
    from ..services.notify import admins, notify
    notify(admins(), "company.pending", f"New company awaiting approval: {cname}",
           f"{cname} registered on LIRES ({name}, {email}). Review and approve it to let them publish jobs.",
           "/admin/companies")
    _send_verification(u)
    return _session(u, 201)


@bp.post("/auth/verify-email")
def verify_email():
    from ..services import tokens
    tok = (request.get_json(silent=True) or {}).get("token") or ""
    user = tokens.read("verify", tok, current_app.config["VERIFY_TTL_H"] * 3600)
    if user is None:
        return err("This link is invalid or has expired. Sign in and request a new one.")
    if not user.email_verified:
        user.email_verified = True
        db.session.commit()
        audit("account.verified", "user", user.user_id, user.user_id)
    return jsonify(ok=True)


@bp.post("/auth/resend-verification")
@roles("admin", "manager", "recruiter", "candidate")
def resend_verification():
    if rate_limited("resend", str(current_user.user_id), (5, 3600)):
        return err("Too many requests. Please try again later.", 429)
    if not current_user.email_verified:
        _send_verification(current_user)
    return jsonify(ok=True)


@bp.post("/auth/forgot-password")
def forgot_password():
    if rate_limited("forgot", client_ip(), current_app.config["RATE_LIMIT_FORGOT"]):
        return err("Too many requests. Please try again later.", 429)
    email = ((request.get_json(silent=True) or {}).get("email") or "").strip().lower()
    user = User.query.filter(db.func.lower(User.email) == email).first() if email else None
    if user is not None and user.is_active:  # same response either way: no account enumeration
        from ..services import tokens
        from ..services.notify import send_email_to_user
        link = f"{current_app.config['APP_BASE_URL']}/reset-password?token={tokens.make('reset', user)}"
        send_email_to_user(user, "Reset your LIRES password",
                           f"Hello {user.name},\nSomeone (hopefully you) asked to reset your LIRES password. The link "
                           f"works once and expires in {current_app.config['RESET_TTL_MIN']} minutes. If you didn't "
                           f"ask for this, you can ignore this email.", link)
        audit("auth.reset_requested", "user", user.user_id, None)
    return jsonify(ok=True)


@bp.post("/auth/reset-password")
def reset_password():
    from ..services import tokens
    b = request.get_json(silent=True) or {}
    user = tokens.read("reset", b.get("token") or "", current_app.config["RESET_TTL_MIN"] * 60)
    if user is None:
        return err("This reset link is invalid, expired or already used. Request a new one.")
    if len(b.get("password") or "") < 8:
        return err("Password must be at least 8 characters")
    user.set_password(b["password"])
    user.email_verified = True  # they proved they own the inbox
    db.session.commit()
    audit("auth.password_reset", "user", user.user_id, user.user_id)
    return jsonify(ok=True)


@bp.get("/auth/me")
@roles(*AUTHENTICATED)
def me():
    return jsonify(user=current_user.to_dict())


@bp.put("/auth/me")
@roles(*AUTHENTICATED)
def update_me():
    """Account preferences the user controls themselves. Only the email-notification switch is accepted here;
    identity, role and company never change through this endpoint."""
    body = request.get_json(silent=True) or {}
    if "notify_email" in body:
        current_user.notify_email = body["notify_email"] is True or str(body["notify_email"]).lower() == "true"
        db.session.commit()
    return jsonify(user=current_user.to_dict())


@bp.post("/auth/change-password")
@roles(*AUTHENTICATED)
def change_password():
    body = request.get_json(silent=True) or {}
    if not current_user.check_password(body.get("current_password") or ""):
        return err("Current password is incorrect", 400)
    new = body.get("new_password") or ""
    if len(new) < 8:
        return err("New password must be at least 8 characters")
    current_user.set_password(new)
    db.session.commit()
    audit("auth.password_changed", "user", current_user.user_id, current_user.user_id)
    return jsonify(ok=True)


# ---------------- User management (UC-07) ----------------
# Platform admin: every user, any role. Company manager: staff of their own company only.
def _users_query():
    if current_user.role == "admin":
        return User.query
    return scope_company(User.query, User)


def _target_user(uid):
    u = _users_query().filter(User.user_id == uid).first()
    if u is None:
        from flask import abort
        abort(404, description="User not found")
    return u


@bp.get("/users")
@roles("admin", "manager")
def list_users():
    users = _users_query().order_by(User.created_at).all()
    return jsonify(users=[u.to_dict() for u in users],
                   counts={r: sum(1 for u in users if u.role == r) for r in ROLES},
                   active=sum(1 for u in users if u.is_active))


def _allowed_roles():
    return ROLES if current_user.role == "admin" else STAFF_ROLES


@bp.post("/users")
@roles("admin", "manager")
def create_user():
    b = request.get_json(silent=True) or {}
    email = (b.get("email") or "").strip().lower()
    if not b.get("name") or "@" not in email:
        return err("Name and a valid email are required")
    if b.get("role") not in _allowed_roles():
        return err("Role must be one of: " + ", ".join(_allowed_roles()))
    if User.query.filter(db.func.lower(User.email) == email).first():
        return err("A user with this email already exists", 409)
    pw = b.get("password") or ""
    if len(pw) < 8:
        return err("Password must be at least 8 characters")
    if current_user.role == "admin":
        cid = qint("company_id", None, b)
        if b["role"] in STAFF_ROLES and (cid is None or db.session.get(Company, cid) is None):
            return err("Company staff need a company")
        cid = cid if b["role"] in STAFF_ROLES else None
    else:
        cid = company_id()
    u = User(name=b["name"].strip()[:120], email=email, role=b["role"], title=b.get("title"),
             department=b.get("department"), is_active=b.get("is_active", True), company_id=cid,
             email_verified=True)  # created by a trusted admin/manager
    u.set_password(pw)
    db.session.add(u)
    db.session.commit()
    audit("user.created", "user", u.user_id, current_user.user_id, email=email, role=u.role)
    return jsonify(user=u.to_dict()), 201


@bp.put("/users/<int:uid>")
@roles("admin", "manager")
def update_user(uid):
    u = _target_user(uid)
    b = request.get_json(silent=True) or {}
    if "role" in b:
        if b["role"] not in _allowed_roles() or (u.role in STAFF_ROLES) != (b["role"] in STAFF_ROLES):
            return err("Invalid role")
        if u.user_id == current_user.user_id and b["role"] != current_user.role:
            return err("You cannot change your own role")
        u.role = b["role"]
    if "is_active" in b:
        if u.user_id == current_user.user_id and not b["is_active"]:
            return err("You cannot deactivate your own account")
        u.is_active = bool(b["is_active"])
    for f in ("name", "title", "department"):
        if f in b:
            setattr(u, f, b[f])
    if b.get("password"):
        if len(b["password"]) < 8:
            return err("Password must be at least 8 characters")
        u.set_password(b["password"])
    db.session.commit()
    audit("user.updated", "user", u.user_id, current_user.user_id,
          fields=[k for k in b.keys() if k != "password"])
    return jsonify(user=u.to_dict())


@bp.delete("/users/<int:uid>")
@roles("admin", "manager")
def deactivate_user(uid):
    u = _target_user(uid)
    if u.user_id == current_user.user_id:
        return err("You cannot deactivate your own account")
    u.is_active = False
    db.session.commit()
    audit("user.deactivated", "user", u.user_id, current_user.user_id)
    return jsonify(user=u.to_dict())
