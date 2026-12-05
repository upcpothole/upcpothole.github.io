from __future__ import annotations

import pytest

from app.schemas import EventIn
from tests.helpers import make_event


def test_ingest_requires_api_key(client):
    response = client.post("/api/v1/events", json=make_event())
    assert response.status_code == 401


def test_ingest_rejects_invalid_api_key(client):
    response = client.post(
        "/api/v1/events", json=make_event(), headers={"X-API-Key": "incorrecta"}
    )
    assert response.status_code == 401


def test_ingest_creates_and_is_idempotent(client):
    headers = {"X-API-Key": "test-ingest-api-key"}
    first = client.post("/api/v1/events", json=make_event(), headers=headers)
    assert first.status_code == 201
    assert first.json()["status"] == "created"
    created = first.json()

    second = client.post("/api/v1/events", json=make_event(), headers=headers)
    assert second.status_code == 200
    assert second.json()["status"] == "already_exists"

    listing = client.get("/api/v1/events")
    assert listing.status_code == 200
    assert listing.headers["x-total-count"] == "1"
    events = listing.json()
    assert len(events) == 1
    event = events[0]
    assert event["event_uuid"] == "test-0001"
    assert event["size_class"] == "medium"
    assert event["bbox_width_px"] == 200.0
    assert event["bbox_height_px"] == 150.0
    assert event["bbox_area_px"] == 30000.0
    assert event["bbox_area_ratio"] == pytest.approx(30000 / (1920 * 1080))
    assert event["bbox_anomaly"] is False
    assert event["latitude"] == pytest.approx(-12.0464)


def test_ingest_accepts_live_event_without_gps_but_hides_it_by_default(client):
    headers = {"X-API-Key": "test-ingest-api-key"}
    payload = make_event(event_uuid="test-nogps", latitude=None, longitude=None)
    response = client.post("/api/v1/events", json=payload, headers=headers)
    assert response.status_code == 201

    assert client.get("/api/v1/events").json() == []
    listing = client.get("/api/v1/events", params={"only_with_gps": "false"})
    assert len(listing.json()) == 1
    assert listing.json()[0]["latitude"] is None


def test_ingest_treats_zero_zero_as_no_gps(client):
    headers = {"X-API-Key": "test-ingest-api-key"}
    payload = make_event(event_uuid="test-zero", latitude=0.0, longitude=0.0)
    response = client.post("/api/v1/events", json=payload, headers=headers)
    assert response.status_code == 201
    event = client.get("/api/v1/events/test-zero").json()
    assert event["latitude"] is None
    assert event["longitude"] is None
    assert event["gps_source"] == "none"


def test_confidence_is_clamped(client):
    headers = {"X-API-Key": "test-ingest-api-key"}
    payload = make_event(event_uuid="test-clamp", confidence=1.7)
    response = client.post("/api/v1/events", json=payload, headers=headers)
    assert response.status_code == 201
    assert client.get("/api/v1/events/test-clamp").json()["confidence"] == 1.0


def test_created_at_is_normalized_to_utc(client):
    headers = {"X-API-Key": "test-ingest-api-key"}
    payload = make_event(event_uuid="test-tz-0001", created_at_utc="2026-12-01T10:00:00-05:00")
    response = client.post("/api/v1/events", json=payload, headers=headers)
    assert response.status_code == 201
    event = client.get("/api/v1/events/test-tz-0001").json()
    assert event["created_at_utc"] == "2026-12-01T15:00:00+00:00"


def test_ingest_rejects_invalid_geometry_and_dates(client):
    headers = {"X-API-Key": "test-ingest-api-key"}
    bad_geometry = make_event(event_uuid="test-badgeom", x2=50, x1=100)
    assert client.post("/api/v1/events", json=bad_geometry, headers=headers).status_code == 422

    naive_date = make_event(event_uuid="test-naive", created_at_utc="2026-12-01T10:00:00")
    assert client.post("/api/v1/events", json=naive_date, headers=headers).status_code == 422

    bad_uuid = make_event(event_uuid="short")
    assert client.post("/api/v1/events", json=bad_uuid, headers=headers).status_code == 422


def test_event_in_recalculates_bbox_even_if_client_sends_wrong_values():
    payload = {
        **make_event(event_uuid="test-recalc"),
        "bbox_width_px": 99999,
        "bbox_height_px": 99999,
        "bbox_area_px": 99999,
        "bbox_area_ratio": 0.99,
        "size_class": "very_large",
        "bbox_anomaly": True,
    }
    event = EventIn(**payload)
    assert event.bbox_width_px == 200.0
    assert event.bbox_height_px == 150.0
    assert event.bbox_area_px == 30000.0
    assert event.bbox_area_ratio == pytest.approx(30000 / (1920 * 1080))
    assert event.size_class == "medium"
    assert event.bbox_anomaly is False
