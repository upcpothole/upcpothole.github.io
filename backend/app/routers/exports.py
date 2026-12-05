from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import require_admin
from app.db import get_db
from app.models import PotholeEvent
from app.services.audit import log_action

router = APIRouter(prefix="/export", tags=["exports"])

CSV_COLUMNS = [
    "event_uuid",
    "created_at_utc",
    "latitude",
    "longitude",
    "class_name",
    "confidence",
    "x1",
    "y1",
    "x2",
    "y2",
    "frame_width",
    "frame_height",
    "bbox_area_ratio",
    "bbox_anomaly",
    "bbox_anomaly_flags",
    "size_class",
    "review_status",
    "has_missed_pothole",
    "review_notes",
    "source_name",
    "device_id",
    "session_id",
    "track_id",
    "speed_kmh",
]


@router.get("/geojson")
def export_geojson(db: Session = Depends(get_db)) -> dict:
    events = db.scalars(
        select(PotholeEvent)
        .where(
            PotholeEvent.latitude.is_not(None),
            PotholeEvent.longitude.is_not(None),
            PotholeEvent.review_status != "false_positive",
        )
        .order_by(PotholeEvent.created_at_utc.desc())
    ).all()

    features = []
    for event in events:
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [event.longitude, event.latitude],
                },
                "properties": {
                    "event_uuid": event.event_uuid,
                    "created_at_utc": event.created_at_utc,
                    "review_status": event.review_status,
                    "confidence": event.confidence,
                    "size_class": event.size_class,
                    "bbox_anomaly": event.bbox_anomaly,
                    "speed_kmh": event.speed_kmh,
                    "source_name": event.source_name,
                },
            }
        )

    return {
        "type": "FeatureCollection",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "features": features,
    }


@router.get("/retraining")
def export_retraining(
    format: Literal["csv", "json"] = Query(default="csv"),
    review_status: str | None = Query(default=None),
    has_missed_pothole: bool | None = Query(default=None),
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
) -> Response:
    stmt = select(PotholeEvent)
    if review_status:
        stmt = stmt.where(PotholeEvent.review_status == review_status)
    if has_missed_pothole is not None:
        stmt = stmt.where(PotholeEvent.has_missed_pothole == has_missed_pothole)
    events = db.scalars(stmt.order_by(PotholeEvent.created_at_utc.desc())).all()

    log_action(
        db,
        actor=admin,
        action="export",
        entity="pothole_events",
        details={
            "format": format,
            "review_status": review_status,
            "has_missed_pothole": has_missed_pothole,
            "rows": len(events),
        },
        commit=True,
    )

    if format == "json":
        payload = [
            {column: getattr(event, column) for column in CSV_COLUMNS} for event in events
        ]
        return Response(
            content=json.dumps(payload, ensure_ascii=False, default=str),
            media_type="application/json; charset=utf-8",
            headers={
                "Content-Disposition": 'attachment; filename="pothole_retraining.json"'
            },
        )

    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=CSV_COLUMNS)
    writer.writeheader()
    for event in events:
        writer.writerow({column: getattr(event, column) for column in CSV_COLUMNS})
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="pothole_retraining.csv"'},
    )
