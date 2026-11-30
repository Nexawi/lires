"""Audit trail (NFR-08, Report §5.2.8): every sensitive action is timestamped with user attribution.
v2: each row also carries the company it belongs to, so companies only ever see their own trail."""
from ..extensions import db
from ..models import AuditLog


def _actor_company(user_id):
    if user_id is None:
        return None
    from ..models import User
    u = db.session.get(User, user_id)
    return u.company_id if u is not None and u.is_staff else None


def audit(action: str, entity: str | None = None, entity_id: int | None = None, user_id: int | None = None,
          commit: bool = True, company_id: int | None = None, **details):
    db.session.add(AuditLog(action=action, entity=entity, entity_id=entity_id, user_id=user_id, details=details,
                            company_id=company_id or _actor_company(user_id)))
    if commit:
        db.session.commit()
