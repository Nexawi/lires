"""Signed, expiring tokens for email verification and password reset (itsdangerous, ships with Flask)."""
from __future__ import annotations

import hashlib
from typing import Literal

from flask import current_app
from itsdangerous import BadSignature, URLSafeTimedSerializer

from ..extensions import db
from ..models import User

Kind = Literal["verify", "reset"]


def _ser(kind: Kind) -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt=f"lires-{kind}")


def _fingerprint(user: User, kind: Kind) -> str:
    # reset tokens are bound to the current password hash, so they stop working once used (single use);
    # verify tokens are bound to the email address they were sent to
    src = user.password_hash if kind == "reset" else user.email
    return hashlib.sha256(src.encode()).hexdigest()[:16]


def make(kind: Kind, user: User) -> str:
    return _ser(kind).dumps({"uid": user.user_id, "h": _fingerprint(user, kind)})


def read(kind: Kind, token: str, max_age_s: int) -> User | None:
    if max_age_s <= 0 or not token:
        return None
    try:
        data = _ser(kind).loads(token, max_age=max_age_s)
    except BadSignature:  # includes SignatureExpired
        return None
    user = db.session.get(User, int(data.get("uid", 0)))
    if user is None or not user.is_active or data.get("h") != _fingerprint(user, kind):
        return None
    return user
