from __future__ import annotations

from datetime import date, datetime, time, timezone

from fastapi import HTTPException, status
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.models import EventSuggestion, PotholeEvent
from app.schemas import EventIn, EventOut, normalize_utc

SIZE_CLASSES = {"small", "medium", "large", "very_large", "unknown"}
REVIEW_STATUSES = {"unreviewed", "confirmed", "false_positive", "repaired"}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_event_from_payload(
    payload: EventIn,
    *,
    origin: str,
    review_status: str = "unreviewed",
    received_at_utc: str | None = None,
) -> PotholeEvent:
    data = payload.model_dump()
    valid_columns = {column.name for column in PotholeEvent.__table__.columns}
    values = {key: value for key, value in data.items() if key in valid_columns}
    values.update(
        {
            "origin": origin,
            "review_status": review_status,
            "has_missed_pothole": False,
            "received_at_utc": received_at_utc or utc_now(),
        }
    )
    return PotholeEvent(**values)


def suggestion_counts(db: Session, event_uuids: list[str]) -> dict[str, dict[str, int]]:
    if not event_uuids:
        return {}
    rows = db.execute(
        select(
            EventSuggestion.event_uuid,
            EventSuggestion.status,
            func.count(EventSuggestion.id),
        )
        .where(EventSuggestion.event_uuid.in_(event_uuids))
        .group_by(EventSuggestion.event_uuid, EventSuggestion.status)
    ).all()
    counts: dict[str, dict[str, int]] = {}
    for event_uuid, suggestion_status, count in rows:
        bucket = counts.setdefault(event_uuid, {})
        bucket[suggestion_status] = int(count)
    return counts


def event_to_out(event: PotholeEvent, counts: dict[str, int] | None = None) -> EventOut:
    output = EventOut.model_validate(event)
    if counts:
        output.suggestions_pending = counts.get("pending", 0)
        output.suggestions_accepted = counts.get("accepted", 0)
        output.suggestions_rejected = counts.get("rejected", 0)
    return output


def apply_event_filters(
    stmt: Select,
    *,
    date_from: str | None,
    date_to: str | None,
    min_confidence: float | None,
    review_status: str | None,
    only_with_gps: bool,
    bbox: str | None,
    size_class: str | None,
) -> Select:
    if date_from:
        stmt = stmt.where(PotholeEvent.created_at_utc >= _parse_date_filter(date_from, end_of_day=False))
    if date_to:
        stmt = stmt.where(PotholeEvent.created_at_utc <= _parse_date_filter(date_to, end_of_day=True))
    if min_confidence is not None:
        stmt = stmt.where(PotholeEvent.confidence >= min_confidence)
    if review_status:
        if review_status not in REVIEW_STATUSES:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="review_status inválido")
        stmt = stmt.where(PotholeEvent.review_status == review_status)
    if only_with_gps:
        stmt = stmt.where(PotholeEvent.latitude.is_not(None), PotholeEvent.longitude.is_not(None))
    if size_class:
        if size_class not in SIZE_CLASSES:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="size_class inválido")
        stmt = stmt.where(PotholeEvent.size_class == size_class)
    if bbox:
        min_lon, min_lat, max_lon, max_lat = _parse_bbox(bbox)
        stmt = stmt.where(
            PotholeEvent.longitude >= min_lon,
            PotholeEvent.longitude <= max_lon,
            PotholeEvent.latitude >= min_lat,
            PotholeEvent.latitude <= max_lat,
        )
    return stmt


def _parse_date_filter(value: str, *, end_of_day: bool) -> str:
    raw = value.strip()
    try:
        if len(raw) == 10:
            parsed_date = date.fromisoformat(raw)
            moment = datetime.combine(
                parsed_date,
                time.max if end_of_day else time.min,
                tzinfo=timezone.utc,
            )
            return moment.isoformat()
        return normalize_utc(raw)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Fecha inválida: {value}",
        ) from exc


def _parse_bbox(value: str) -> tuple[float, float, float, float]:
    try:
        parts = [float(part) for part in value.split(",")]
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="bbox debe ser min_lon,min_lat,max_lon,max_lat",
        ) from exc
    if len(parts) != 4:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="bbox debe tener 4 valores",
        )
    min_lon, min_lat, max_lon, max_lat = parts
    if not (-180 <= min_lon <= 180 and -180 <= max_lon <= 180):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="longitud fuera de rango")
    if not (-90 <= min_lat <= 90 and -90 <= max_lat <= 90):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="latitud fuera de rango")
    if min_lon > max_lon or min_lat > max_lat:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="bbox inválido")
    return min_lon, min_lat, max_lon, max_lat
