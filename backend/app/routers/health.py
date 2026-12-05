from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import PotholeEvent

router = APIRouter(tags=["health"])


@router.get("/health")
def health(db: Session = Depends(get_db)) -> dict:
    db_status = "ok"
    events_count = 0
    try:
        db.execute(text("SELECT 1"))
        events_count = int(db.scalar(select(func.count(PotholeEvent.id))) or 0)
    except Exception:  # pragma: no cover - defensivo
        db_status = "error"
    return {
        "status": "ok" if db_status == "ok" else "degraded",
        "db": db_status,
        "events_count": events_count,
    }
