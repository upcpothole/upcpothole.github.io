from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.config import settings
from app.models import EventSuggestion


def purge_old_suggestions(db: Session) -> int:
    """Borra sugerencias pendientes con más de N días.

    Las sugerencias ya moderadas se conservan para auditoría (decisión del
    usuario). Devuelve el número de filas eliminadas.
    """
    cutoff = (
        datetime.now(timezone.utc) - timedelta(days=settings.suggestion_retention_days)
    ).isoformat()
    result = db.execute(
        delete(EventSuggestion).where(
            EventSuggestion.status == "pending",
            EventSuggestion.created_at_utc < cutoff,
        )
    )
    db.commit()
    return int(result.rowcount or 0)
