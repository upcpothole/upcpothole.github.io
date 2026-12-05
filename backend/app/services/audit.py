from __future__ import annotations

import json
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import AuditLog


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def log_action(
    db: Session,
    *,
    actor: str,
    action: str,
    entity: str,
    entity_id: str | None = None,
    details: dict | None = None,
    commit: bool = False,
) -> AuditLog:
    entry = AuditLog(
        actor=actor,
        action=action,
        entity=entity,
        entity_id=entity_id,
        details_json=json.dumps(details, ensure_ascii=False, default=str) if details else None,
        created_at_utc=utc_now(),
    )
    db.add(entry)
    if commit:
        db.commit()
    return entry
