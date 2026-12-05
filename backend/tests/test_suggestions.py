from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.db import SessionLocal
from app.models import EventSuggestion
from app.rate_limit import limiter
from app.retention import purge_old_suggestions
from tests.helpers import make_event

API_KEY = {"X-API-Key": "test-ingest-api-key"}


def _create_event(client, event_uuid: str = "sug-0001"):
    response = client.post(
        "/api/v1/events", json=make_event(event_uuid=event_uuid), headers=API_KEY
    )
    assert response.status_code == 201, response.text


def test_suggestion_does_not_change_official_status(client):
    _create_event(client)
    response = client.post(
        "/api/v1/events/sug-0001/suggestions",
        json={"suggested_status": "repaired", "note": "Lo taparon ayer"},
    )
    assert response.status_code == 201
    assert response.json()["status"] == "pending"

    event = client.get("/api/v1/events/sug-0001").json()
    assert event["review_status"] == "unreviewed"
    assert event["suggestions_pending"] == 1


def test_suggestion_is_deduped_per_event_ip_day(client):
    _create_event(client)
    body = {"suggested_status": "confirmed"}
    first = client.post("/api/v1/events/sug-0001/suggestions", json=body)
    assert first.status_code == 201
    second = client.post("/api/v1/events/sug-0001/suggestions", json=body)
    assert second.status_code == 200
    assert second.json()["status"] == "already_suggested"

    other_ip = client.post(
        "/api/v1/events/sug-0001/suggestions",
        json=body,
        headers={"X-Forwarded-For": "203.0.113.10"},
    )
    assert other_ip.status_code == 201


def test_honeypot_is_silently_ignored(client):
    _create_event(client)
    response = client.post(
        "/api/v1/events/sug-0001/suggestions",
        json={"suggested_status": "confirmed", "website": "http://spam.example"},
    )
    assert response.status_code == 202
    assert response.json()["status"] == "ignored"

    db = SessionLocal()
    try:
        assert db.scalars(select(EventSuggestion)).all() == []
    finally:
        db.close()


def test_moderation_accepts_and_applies_official_status(client, admin_headers):
    _create_event(client)
    created = client.post(
        "/api/v1/events/sug-0001/suggestions", json={"suggested_status": "repaired"}
    ).json()

    listing = client.get("/api/v1/suggestions", headers=admin_headers)
    assert listing.status_code == 200
    assert len(listing.json()) == 1

    response = client.patch(
        f"/api/v1/suggestions/{created['id']}",
        json={"status": "accepted"},
        headers=admin_headers,
    )
    assert response.status_code == 200
    assert response.json()["status"] == "accepted"

    event = client.get("/api/v1/events/sug-0001").json()
    assert event["review_status"] == "repaired"
    assert event["reviewed_by"] == "admin"

    again = client.patch(
        f"/api/v1/suggestions/{created['id']}",
        json={"status": "rejected"},
        headers=admin_headers,
    )
    assert again.status_code == 409


def test_moderation_rejects_without_changing_event(client, admin_headers):
    _create_event(client)
    created = client.post(
        "/api/v1/events/sug-0001/suggestions", json={"suggested_status": "confirmed"}
    ).json()

    response = client.patch(
        f"/api/v1/suggestions/{created['id']}",
        json={"status": "rejected"},
        headers=admin_headers,
    )
    assert response.status_code == 200
    assert client.get("/api/v1/events/sug-0001").json()["review_status"] == "unreviewed"


def test_suggestion_rate_limit(client):
    _create_event(client)
    limiter.enabled = True
    if hasattr(limiter, "reset"):
        limiter.reset()
    headers = {"X-Forwarded-For": "198.51.100.77"}
    statuses = []
    try:
        for _ in range(6):
            response = client.post(
                "/api/v1/events/sug-0001/suggestions",
                json={"suggested_status": "confirmed"},
                headers=headers,
            )
            statuses.append(response.status_code)
    finally:
        limiter.enabled = False
    assert statuses[-1] == 429
    assert statuses[:5] != [429] * 5


def test_retention_deletes_old_pending_but_keeps_moderated(client):
    _create_event(client)
    old_pending = (datetime.now(timezone.utc) - timedelta(days=100)).isoformat()
    old_accepted = (datetime.now(timezone.utc) - timedelta(days=100)).isoformat()

    db = SessionLocal()
    try:
        db.add(
            EventSuggestion(
                event_uuid="sug-0001",
                suggested_status="confirmed",
                ip_hash="ip-1",
                created_at_utc=old_pending,
                dedupe_day="2026-01-01",
                status="pending",
            )
        )
        db.add(
            EventSuggestion(
                event_uuid="sug-0001",
                suggested_status="confirmed",
                ip_hash="ip-2",
                created_at_utc=old_accepted,
                dedupe_day="2026-01-01",
                status="accepted",
            )
        )
        db.commit()

        deleted = purge_old_suggestions(db)
        assert deleted == 1
        remaining = db.scalars(select(EventSuggestion)).all()
        assert len(remaining) == 1
        assert remaining[0].status == "accepted"
    finally:
        db.close()
