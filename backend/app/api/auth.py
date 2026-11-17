from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import create_access_token, current_user

from ..extensions import db
from ..models import ROLES, User, utcnow
from ..services.audit import audit
from .common import ANY, MANAGERS, client_ip, err, get_or_404, rate_limited, roles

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
    want = body.get("role")
    if want and want != user.role:
        return err(f"This account is registered as '{user.role}', not '{want}'.", 403)
    user.last_login = utcnow()
    db.session.commit()
    audit("auth.login", "user", user.user_id, user.user_id)
    token = create_access_token(identity=str(user.user_id), additional_claims={"role": user.role})
    return jsonify(access_token=token, user=user.to_dict())


@bp.get("/auth/me")
@roles(*ANY)
def me():
    return jsonify(user=current_user.to_dict())


@bp.post("/auth/change-password")
@roles(*ANY)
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


# ---------------- User management (UC-07, System Admin) ----------------
@bp.get("/users")
@roles(*MANAGERS)
def list_users():
    users = User.query.order_by(User.created_at).all()
    return jsonify(users=[u.to_dict() for u in users],
                   counts={r: sum(1 for u in users if u.role == r) for r in ROLES},
                   active=sum(1 for u in users if u.is_active))


@bp.post("/users")
@roles("admin")
def create_user():
    b = request.get_json(silent=True) or {}
    email = (b.get("email") or "").strip().lower()
    if not b.get("name") or "@" not in email:
        return err("Name and a valid email are required")
    if b.get("role") not in ROLES:
        return err("Role must be admin, manager or recruiter")
    if User.query.filter(db.func.lower(User.email) == email).first():
        return err("A user with this email already exists", 409)
    pw = b.get("password") or ""
    if len(pw) < 8:
        return err("Password must be at least 8 characters")
    u = User(name=b["name"].strip(), email=email, role=b["role"], title=b.get("title"),
             department=b.get("department"), is_active=b.get("is_active", True))
    u.set_password(pw)
    db.session.add(u)
    db.session.commit()
    audit("user.created", "user", u.user_id, current_user.user_id, email=email, role=u.role)
    return jsonify(user=u.to_dict()), 201


@bp.put("/users/<int:uid>")
@roles("admin")
def update_user(uid):
    u = get_or_404(User, uid)
    b = request.get_json(silent=True) or {}
    if "role" in b:
        if b["role"] not in ROLES:
            return err("Invalid role")
        if u.user_id == current_user.user_id and b["role"] != "admin":
            return err("You cannot remove your own admin role")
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
@roles("admin")
def deactivate_user(uid):
    u = get_or_404(User, uid)
    if u.user_id == current_user.user_id:
        return err("You cannot deactivate your own account")
    u.is_active = False
    db.session.commit()
    audit("user.deactivated", "user", u.user_id, current_user.user_id)
    return jsonify(user=u.to_dict())
