from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import PotholeEvent

router = APIRouter(tags=["stats"])


@router.get("/stats")
def stats(db: Session = Depends(get_db)) -> dict:
    now = datetime.now(timezone.utc)
    last_30 = (now - timedelta(days=30)).isoformat()
    last_24h = (now - timedelta(hours=24)).isoformat()

    total = int(db.scalar(select(func.count(PotholeEvent.id))) or 0)
    by_status_rows = db.execute(
        select(PotholeEvent.review_status, func.count(PotholeEvent.id)).group_by(
            PotholeEvent.review_status
        )
    ).all()
    with_gps = int(
        db.scalar(
            select(func.count(PotholeEvent.id)).where(
                PotholeEvent.latitude.is_not(None),
                PotholeEvent.longitude.is_not(None),
            )
        )
        or 0
    )
    avg_confidence = db.scalar(select(func.avg(PotholeEvent.confidence)))
    last_30_days = int(
        db.scalar(
            select(func.count(PotholeEvent.id)).where(PotholeEvent.created_at_utc >= last_30)
        )
        or 0
    )
    last_24_hours = int(
        db.scalar(
            select(func.count(PotholeEvent.id)).where(PotholeEvent.created_at_utc >= last_24h)
        )
        or 0
    )
    latest = db.scalar(select(func.max(PotholeEvent.created_at_utc)))
    clean_speed_expr = func.coalesce(PotholeEvent.speed_clean_kmh, PotholeEvent.speed_kmh)
    avg_speed = db.scalar(select(func.avg(clean_speed_expr)))
    max_speed = db.scalar(select(func.max(clean_speed_expr)))
    speed_anomalies_count = int(
        db.scalar(
            select(func.count(PotholeEvent.id)).where(PotholeEvent.speed_anomaly.is_(True))
        )
        or 0
    )

    return {
        "total": total,
        "by_status": {status_name: int(count) for status_name, count in by_status_rows},
        "with_gps": with_gps,
        "without_gps": total - with_gps,
        "avg_confidence": round(float(avg_confidence), 4) if avg_confidence is not None else None,
        "avg_speed_kmh": round(float(avg_speed), 1) if avg_speed is not None else None,
        "max_speed_kmh": round(float(max_speed), 1) if max_speed is not None else None,
        "speed_anomalies_count": speed_anomalies_count,
        "last_30_days": last_30_days,
        "last_24_hours": last_24_hours,
        "latest_event_at": latest,
    }
