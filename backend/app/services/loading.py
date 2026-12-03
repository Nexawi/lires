"""Eager-loading options for list endpoints (frontend redesign, Task 1).

Serialising an Application touches its candidate (and skills), job, uploader and report. Loaded lazily that is one
query per row per relationship, and every query is a network round trip to Supabase. These options load them in a
fixed number of queries whatever the number of rows."""
from sqlalchemy.orm import joinedload, selectinload

from ..models import Application, Candidate, EvaluationReport


def application_row_options(with_candidate: bool = True) -> list:
    opts = [joinedload(Application.job), joinedload(Application.uploader), selectinload(Application.report)]
    if with_candidate:
        opts.append(joinedload(Application.candidate).selectinload(Candidate.skills))
    return opts


def report_row_options() -> list:
    return [joinedload(EvaluationReport.application).joinedload(Application.candidate),
            joinedload(EvaluationReport.application).joinedload(Application.job)]
