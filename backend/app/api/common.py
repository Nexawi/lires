"""Shared API helpers: role-based access control (FR-11, Report §5.2.1) and error responses."""
from functools import wraps

from flask import jsonify
from flask_jwt_extended import current_user, verify_jwt_in_request

from ..extensions import db, jwt
from ..models import User


@jwt.user_lookup_loader
def _load_user(_header, data):
    return db.session.get(User, int(data["sub"]))


@jwt.user_lookup_error_loader
def _user_missing(_header, _data):
    return jsonify(error="Account not found"), 401


def roles(*allowed: str):
    """Server-side permission check — hiding a button in React is not security (Report §5.2.1)."""
    def deco(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            if current_user is None or not current_user.is_active:
                return jsonify(error="Account disabled"), 403
            if allowed and current_user.role not in allowed:
                return jsonify(error="You do not have permission for this action"), 403
            return fn(*args, **kwargs)
        return wrapper
    return deco


ANY = ("admin", "manager", "recruiter")
MANAGERS = ("admin", "manager")


def err(msg: str, code: int = 400, **extra):
    return jsonify(error=msg, **extra), code


def get_or_404(model, pk):
    obj = db.session.get(model, pk)
    if obj is None:
        from flask import abort
        abort(404, description=f"{model.__name__} not found")
    return obj
