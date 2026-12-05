from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import get_client_ip, hash_ip, hash_user_agent, require_admin
from app.db import get_db
from app.models import EventSuggestion, PotholeEvent
from app.rate_limit import limiter
from app.retention import purge_old_suggestions
from app.schemas import SuggestionIn, SuggestionModerationIn, SuggestionOut
from app.services.audit import log_action
from app.services.events import utc_now

router = APIRouter(tags=["suggestions"])

ACCEPTED_STATUS_MAP = {
    "confirmed": "confirmed",
    "repaired": "repaired",
    "not_a_pothole": "false_positive",
}


@router.post("/events/{event_uuid}/suggestions", status_code=status.HTTP_201_CREATED)
@limiter.limit("5/hour")
@limiter.limit("20/day")
def create_suggestion(
    request: Request,
    event_uuid: str,
    payload: SuggestionIn,
    db: Session = Depends(get_db),
) -> dict:
    # Honeypot: responder como si se hubiera aceptado, pero no guardar nada.
    if payload.website and payload.website.strip():
        return JSONResponse(status_code=202, content={"status": "ignored"})

    event = db.scalar(select(PotholeEvent).where(PotholeEvent.event_uuid == event_uuid))
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento no encontrado")

    ip = get_client_ip(request)
    ip_hash = hash_ip(ip)
    dedupe_day = datetime.now(timezone.utc).date().isoformat()
    existing = db.scalar(
        select(EventSuggestion).where(
            EventSuggestion.event_uuid == event_uuid,
            EventSuggestion.ip_hash == ip_hash,
            EventSuggestion.dedupe_day == dedupe_day,
        )
    )
    if existing:
        return JSONResponse(status_code=200, content={"status": "already_suggested"})

    suggestion = EventSuggestion(
        event_uuid=event_uuid,
        suggested_status=payload.suggested_status,
        note=(payload.note or "").strip() or None,
        anon_hash=ip_hash,
        ip_hash=ip_hash,
        user_agent_hash=hash_user_agent(request.headers.get("User-Agent")),
        created_at_utc=utc_now(),
        dedupe_day=dedupe_day,
        status="pending",
    )
    db.add(suggestion)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return JSONResponse(status_code=200, content={"status": "already_suggested"})
    return {"status": "pending", "id": suggestion.id, "event_uuid": event_uuid}


@router.get("/suggestions", response_model=list[SuggestionOut])
def list_suggestions(
    suggestion_status: Literal["pending", "accepted", "rejected"] | None = Query(
        default=None, alias="status"
    ),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: str = Depends(require_admin),
):
    stmt = select(EventSuggestion)
    if suggestion_status:
        stmt = stmt.where(EventSuggestion.status == suggestion_status)
    return list(
        db.scalars(
            stmt.order_by(EventSuggestion.created_at_utc.desc(), EventSuggestion.id.desc())
            .offset(offset)
            .limit(limit)
        ).all()
    )


@router.post("/suggestions/purge")
def purge_suggestions(
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
) -> dict:
    deleted = purge_old_suggestions(db)
    log_action(
        db,
        actor=admin,
        action="purge_suggestions",
        entity="event_suggestions",
        details={"deleted": deleted},
        commit=True,
    )
    return {"deleted": deleted}


@router.patch("/suggestions/{suggestion_id}", response_model=SuggestionOut)
def moderate_suggestion(
    suggestion_id: int,
    payload: SuggestionModerationIn,
    db: Session = Depends(get_db),
    admin: str = Depends(require_admin),
) -> SuggestionOut:
    suggestion = db.get(EventSuggestion, suggestion_id)
    if not suggestion:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sugerencia no encontrada")
    if suggestion.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La sugerencia ya fue moderada",
        )

    suggestion.status = payload.status
    suggestion.moderated_at_utc = utc_now()
    suggestion.moderated_by = admin

    event_status = None
    if payload.status == "accepted":
        event = db.scalar(
            select(PotholeEvent).where(PotholeEvent.event_uuid == suggestion.event_uuid)
        )
        if not event:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento no encontrado")
        event_status = ACCEPTED_STATUS_MAP[suggestion.suggested_status]
        event.review_status = event_status
        event.reviewed_at_utc = suggestion.moderated_at_utc
        event.reviewed_by = admin

    db.commit()
    db.refresh(suggestion)
    log_action(
        db,
        actor=admin,
        action="moderation",
        entity="event_suggestion",
        entity_id=str(suggestion.id),
        details={
            "decision": payload.status,
            "suggested_status": suggestion.suggested_status,
            "event_status": event_status,
        },
        commit=True,
    )
    return suggestion
