from __future__ import annotations

from tests.helpers import make_event

API_KEY = {"X-API-Key": "test-ingest-api-key"}


def _create(client, event_uuid: str, **overrides):
    response = client.post(
        "/api/v1/events", json=make_event(event_uuid=event_uuid, **overrides), headers=API_KEY
    )
    assert response.status_code == 201, response.text


def test_filters(client, admin_headers):
    _create(
        client,
        "filter-0001",
        created_at_utc="2026-12-01T10:00:00+00:00",
        latitude=-12.05,
        longitude=-77.05,
        confidence=0.9,
    )
    _create(
        client,
        "filter-0002",
        created_at_utc="2026-12-03T10:00:00+00:00",
        latitude=-12.20,
        longitude=-77.20,
        confidence=0.5,
        x1=400,
        y1=500,
        x2=480,
        y2=578,
    )
    _create(
        client,
        "filter-0003",
        created_at_utc="2026-12-02T10:00:00+00:00",
        latitude=None,
        longitude=None,
        confidence=0.8,
    )
    _create(client, "filter-0004", latitude=-12.3, longitude=-77.3)
    client.patch(
        "/api/v1/events/filter-0004/review",
        json={"review_status": "false_positive"},
        headers=admin_headers,
    )

    # Público: 2 con GPS y no falsos positivos.
    all_public = client.get("/api/v1/events")
    assert all_public.headers["x-total-count"] == "2"

    by_date = client.get("/api/v1/events", params={"date_from": "2026-12-02"})
    assert [event["event_uuid"] for event in by_date.json()] == ["filter-0002"]

    by_confidence = client.get("/api/v1/events", params={"min_confidence": 0.8})
    assert [event["event_uuid"] for event in by_confidence.json()] == ["filter-0001"]

    by_size = client.get("/api/v1/events", params={"size_class": "small"})
    assert [event["event_uuid"] for event in by_size.json()] == ["filter-0002"]

    by_bbox = client.get(
        "/api/v1/events", params={"bbox": "-77.25,-12.25,-77.15,-12.15"}
    )
    assert [event["event_uuid"] for event in by_bbox.json()] == ["filter-0002"]

    by_gps = client.get("/api/v1/events", params={"only_with_gps": "false"})
    assert by_gps.headers["x-total-count"] == "3"

    page = client.get("/api/v1/events", params={"limit": 1, "offset": 1})
    assert len(page.json()) == 1
    assert page.headers["x-total-count"] == "2"

    # El admin sí puede filtrar falsos positivos.
    admin_fp = client.get(
        "/api/v1/events",
        params={"review_status": "false_positive"},
        headers=admin_headers,
    )
    assert [event["event_uuid"] for event in admin_fp.json()] == ["filter-0004"]

    # El público pidiendo falsos positivos recibe lista vacía.
    public_fp = client.get(
        "/api/v1/events", params={"review_status": "false_positive"}
    )
    assert public_fp.status_code == 200
    assert public_fp.json() == []
