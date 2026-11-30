"""Application timeline events — what the candidate sees as "how far my application has got"."""
from ..extensions import db
from ..models import ApplicationEvent

STAGE_LABELS = {
    "received": "Application received", "processing": "AI screening", "evaluated": "Under review",
    "shortlisted": "Shortlisted", "interview": "Interview", "hold": "On hold", "rejected": "Not selected",
    "hired": "Offer", "withdrawn": "Withdrawn", "failed": "Needs attention",
}


def record_event(app, status: str, actor_user_id: int | None = None, label: str | None = None,
                 commit: bool = False) -> ApplicationEvent:
    ev = ApplicationEvent(application_id=app.application_id, status=status,
                          label=label or STAGE_LABELS.get(status, status.title()), actor_user_id=actor_user_id)
    db.session.add(ev)
    if commit:
        db.session.commit()
    return ev
