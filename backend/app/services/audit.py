"""Audit trail (NFR-08, Report §5.2.8): every sensitive action is timestamped with user attribution."""
from ..extensions import db
from ..models import AuditLog


def audit(action: str, entity: str | None = None, entity_id: int | None = None, user_id: int | None = None,
          commit: bool = True, **details):
    db.session.add(AuditLog(action=action, entity=entity, entity_id=entity_id, user_id=user_id, details=details))
    if commit:
        db.session.commit()
