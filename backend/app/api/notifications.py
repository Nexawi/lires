"""In-app notifications for every signed-in role (v2)."""
from flask import Blueprint, jsonify, request
from flask_jwt_extended import current_user

from ..extensions import db
from ..models import Notification, utcnow
from .common import AUTHENTICATED, roles

bp = Blueprint("notifications", __name__)


def _mine():
    return Notification.query.filter(Notification.user_id == current_user.user_id)


def _unread() -> int:
    return _mine().filter(Notification.read_at.is_(None)).count()


@bp.get("/notifications")
@roles(*AUTHENTICATED)
def list_notifications():
    q = _mine()
    if request.args.get("unread") in ("1", "true"):
        q = q.filter(Notification.read_at.is_(None))
    limit = max(1, min(200, request.args.get("limit", 50, type=int)))
    rows = q.order_by(Notification.created_at.desc(), Notification.notification_id.desc()).limit(limit).all()
    return jsonify(items=[n.to_dict() for n in rows], unread=_unread())


@bp.get("/notifications/unread-count")
@roles(*AUTHENTICATED)
def unread_count():
    return jsonify(unread=_unread())


@bp.post("/notifications/read")
@roles(*AUTHENTICATED)
def mark_read():
    b = request.get_json(silent=True) or {}
    q = _mine().filter(Notification.read_at.is_(None))
    if not b.get("all"):
        ids = [i for i in (b.get("ids") or []) if isinstance(i, int)][:500]
        q = q.filter(Notification.notification_id.in_(ids or [-1]))
    q.update({"read_at": utcnow()}, synchronize_session=False)
    db.session.commit()
    return jsonify(unread=_unread())
