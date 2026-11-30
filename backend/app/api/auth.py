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


@bp.get("/auth/me")
@roles(*AUTHENTICATED)
def me():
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
