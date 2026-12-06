from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import require_admin, require_api_key
from app.config import settings
from app.db import get_db
from app.models import PotholeEvent
from app.rate_limit import limiter
from app.schemas import (
    BatchIn,
    BatchOut,
    CheckExistingIn,
    CheckExistingOut,
    EventIn,
    EventOut,
    ManualReportIn,
    ReviewIn,
)
from app.services.audit import log_action
from app.services.events import (
    apply_event_filters,
    create_event_from_payload,
    event_to_out,
    suggestion_counts,
    utc_now,
)
from app.services.speed_filter import filter_recent_context, recalculate_all_speeds

router = APIRouter(prefix="/events", tags=["events"])
admin_router = APIRouter(prefix="/admin", tags=["admin"])

SizeClass = Literal["small", "medium", "large", "very_large", "unknown"]
ReviewStatus = Literal["unreviewed", "confirmed", "false_positive", "repaired"]


def _optional_admin_dependency(authorization: str | None = Header(default=None)) -> bool:
    from app.auth import optional_admin

    return optional_admin(authorization)


@router.post("", status_code=status.HTTP_201_CREATED)
@limiter.limit("60/minute")
def ingest_event(
    request: Request,
    payload: EventIn,
    db: Session = Depends(get_db),
    _api_key: None = Depends(require_api_key),
) -> dict:
    existing = db.scalar(select(PotholeEvent).where(PotholeEvent.event_uuid == payload.event_uuid))
    if existing:
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={"status": "already_exists", "event_uuid": payload.event_uuid},
        )

    event = create_event_from_payload(payload, origin="rpi_live")
    db.add(event)
    try:
        db.flush()
        filter_recent_context(db, [event])
        db.commit()
    except IntegrityError:
        db.rollback()
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={"status": "already_exists", "event_uuid": payload.event_uuid},
        )
    db.refresh(event)
    return {
        "status": "created",
        "event_uuid": event.event_uuid,
        "id": event.id,
        "bbox_anomaly": event.bbox_anomaly,
        "size_class": event.size_class,
    }


@router.get("", response_model=list[EventOut])
def list_events(
    response: Response,
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    min_confidence: float | None = Query(default=None, ge=0, le=1),
    review_status: ReviewStatus | None = Query(default=None),
    only_with_gps: bool = Query(default=True),
    bbox: str | None = Query(default=None),
    size_class: SizeClass | None = Query(default=None),
    limit: int = Query(default=settings.default_limit, ge=1, le=settings.max_limit),
    offset: int = Query(default=0, ge=0),
    is_admin: bool = Depends(_optional_admin_dependency),
    db: Session = Depends(get_db),
):
    # El público nunca ve falsos positivos, aunque los pida explícitamente.
    if not is_admin and review_status == "false_positive":
        response.headers["X-Total-Count"] = "0"
        return []

    stmt = select(PotholeEvent)
    if not is_admin:
        stmt = stmt.where(PotholeEvent.review_status != "false_positive")

    stmt = apply_event_filters(
        stmt,
        date_from=date_from,
        date_to=date_to,
        min_confidence=min_confidence,
        review_status=review_status,
        only_with_gps=only_with_gps,
        bbox=bbox,
        size_class=size_class,
    )

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = int(db.scalar(count_stmt) or 0)
    response.headers["X-Total-Count"] = str(total)

    rows = db.scalars(
        stmt.order_by(PotholeEvent.created_at_utc.desc(), PotholeEvent.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    counts = suggestion_counts(db, [row.event_uuid for row in rows])
    return [event_to_out(row, counts.get(row.event_uuid)) for row in rows]


@router.post("/check-existing", response_model=CheckExistingOut)
def check_existing(
    payload: CheckExistingIn,
    db: Session = Depends(get_db),
    _admin: str = Depends(require_admin),
) -> CheckExistingOut:
    requested = payload.event_uuids
    existing = set(
        db.scalars(
            select(PotholeEvent.event_uuid).where(PotholeEvent.event_uuid.in_(requested))
        ).all()
    )
    return CheckExistingOut(existing=[uuid for uuid in requested if uuid in existing])


@router.post("/batch", response_model=BatchOut)
@limiter.limit("30/minute")
def import_batch(
    request: Request,
    payload: BatchIn,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
) -> BatchOut:
    inserted = 0
    skipped_existing = 0
    skipped_no_gps = 0
    errors: list[dict] = []
    seen = set(
        db.scalars(
            select(PotholeEvent.event_uuid).where(
                PotholeEvent.event_uuid.in_([event.event_uuid for event in payload.events])
            )
        ).all()
    )
    now = utc_now()
    created_events: list[PotholeEvent] = []

    for item in sorted(payload.events, key=lambda ev: ev.created_at_utc):
        if item.latitude is None or item.longitude is None:
            skipped_no_gps += 1
            seen.add(item.event_uuid)
            continue
        if item.event_uuid in seen:
            skipped_existing += 1
            continue
        try:
            with db.begin_nested():
                ev = create_event_from_payload(
                    item,
                    origin="db_import",
                    review_status="unreviewed",
                    received_at_utc=now,
                )
                db.add(ev)
                db.flush()
            created_events.append(ev)
            inserted += 1
            seen.add(item.event_uuid)
        except IntegrityError:
            skipped_existing += 1
            seen.add(item.event_uuid)
        except Exception as exc:  # pragma: no cover - defensivo
            errors.append({"event_uuid": item.event_uuid, "reason": str(exc)})

    if created_events:
        filter_recent_context(db, created_events)
    db.commit()
    log_action(
        db,
        actor=admin,
        action="import",
        entity="pothole_events",
        details={
            "inserted": inserted,
            "skipped_existing": skipped_existing,
            "skipped_no_gps": skipped_no_gps,
            "errors": len(errors),
        },
        commit=True,
    )
    return BatchOut(
        inserted=inserted,
        skipped_existing=skipped_existing,
        skipped_no_gps=skipped_no_gps,
        errors=errors,
    )


@router.patch("/{event_uuid}/review", response_model=EventOut)
def review_event(
    event_uuid: str,
    payload: ReviewIn,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
) -> EventOut:
    event = db.scalar(select(PotholeEvent).where(PotholeEvent.event_uuid == event_uuid))
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento no encontrado")

    previous = event.review_status
    event.review_status = payload.review_status
    if payload.has_missed_pothole is not None:
        event.has_missed_pothole = payload.has_missed_pothole
    if payload.review_notes is not None:
        event.review_notes = payload.review_notes
    event.reviewed_at_utc = utc_now()
    event.reviewed_by = admin
    db.commit()
    log_action(
        db,
        actor=admin,
        action="review",
        entity="pothole_event",
        entity_id=event_uuid,
        details={"from": previous, "to": payload.review_status},
        commit=True,
    )
    counts = suggestion_counts(db, [event.event_uuid])
    return event_to_out(event, counts.get(event.event_uuid))


@router.post("/manual", response_model=EventOut, status_code=status.HTTP_201_CREATED)
def manual_report(
    payload: ManualReportIn,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
) -> EventOut:
    import uuid

    now = utc_now()
    event = PotholeEvent(
        event_uuid=f"manual-{uuid.uuid4().hex}",
        schema_version=1,
        created_at_utc=payload.created_at_utc or now,
        received_at_utc=now,
        origin="manual_report",
        device_id="manual",
        session_id="manual",
        track_id=None,
        class_name="pothole",
        confidence=1.0,
        x1=0.0,
        y1=0.0,
        x2=0.0,
        y2=0.0,
        frame_width=None,
        frame_height=None,
        bbox_width_px=0.0,
        bbox_height_px=0.0,
        bbox_area_px=0.0,
        bbox_area_ratio=0.0,
        bbox_anomaly=False,
        bbox_anomaly_flags="MANUAL_REPORT",
        size_class="unknown",
        size_rank=0,
        source_name="manual_report",
        frame_index=None,
        latitude=payload.latitude,
        longitude=payload.longitude,
        gps_source="gps",
        speed_source="none",
        review_status="confirmed",
        has_missed_pothole=True,
        review_notes=payload.review_notes,
        reviewed_at_utc=now,
        reviewed_by=admin,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    log_action(
        db,
        actor=admin,
        action="manual_report",
        entity="pothole_event",
        entity_id=event.event_uuid,
        details={"latitude": payload.latitude, "longitude": payload.longitude},
        commit=True,
    )
    return event_to_out(event)


@router.delete("/demo", status_code=status.HTTP_200_OK)
def delete_demo_data(
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
) -> dict:
    if not settings.enable_demo_seed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Los datos demo están deshabilitados (ENABLE_DEMO_SEED=false)",
        )
    result = db.execute(delete(PotholeEvent).where(PotholeEvent.origin == "demo"))
    deleted = int(result.rowcount or 0)
    db.commit()
    log_action(
        db,
        actor=admin,
        action="delete_demo",
        entity="pothole_events",
        details={"deleted": deleted},
        commit=True,
    )
    return {"deleted": deleted}


@router.delete("/{event_uuid}", status_code=status.HTTP_200_OK)
def delete_event(
    event_uuid: str,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
) -> dict:
    event = db.scalar(select(PotholeEvent).where(PotholeEvent.event_uuid == event_uuid))
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento no encontrado")
    origin = event.origin
    session_id = event.session_id
    db.delete(event)
    db.commit()
    log_action(
        db,
        actor=admin,
        action="delete_event",
        entity="pothole_event",
        entity_id=event_uuid,
        details={"origin": origin, "session_id": session_id},
        commit=True,
    )
    return {"deleted": True, "event_uuid": event_uuid}


@router.get("/{event_uuid}", response_model=EventOut)
def get_event(
    event_uuid: str,
    is_admin: bool = Depends(_optional_admin_dependency),
    db: Session = Depends(get_db),
) -> EventOut:
    event = db.scalar(select(PotholeEvent).where(PotholeEvent.event_uuid == event_uuid))
    if not event or (event.review_status == "false_positive" and not is_admin):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento no encontrado")
    counts = suggestion_counts(db, [event.event_uuid])
    return event_to_out(event, counts.get(event.event_uuid))


@admin_router.post("/recalculate-speeds", status_code=status.HTTP_200_OK)
def recalculate_speeds(
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
) -> dict:
    processed, anomalies_found = recalculate_all_speeds(db)
    log_action(
        db,
        actor=admin,
        action="recalculate_speeds",
        entity="pothole_events",
        details={"processed": processed, "anomalies_found": anomalies_found},
        commit=True,
    )
    return {"processed": processed, "anomalies_found": anomalies_found}
