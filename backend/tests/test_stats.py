from __future__ import annotations

from tests.helpers import make_event

API_KEY = {"X-API-Key": "test-ingest-api-key"}


def _create(client, event_uuid: str, **overrides):
    response = client.post(
        "/api/v1/events", json=make_event(event_uuid=event_uuid, **overrides), headers=API_KEY
    )
    assert response.status_code == 201, response.text


def test_stats(client, admin_headers):
    _create(client, "stats-0001")
    _create(client, "stats-0002")
    _create(client, "stats-0003", latitude=None, longitude=None)
    client.patch(
        "/api/v1/events/stats-0001/review",
        json={"review_status": "confirmed"},
        headers=admin_headers,
    )
    client.patch(
        "/api/v1/events/stats-0002/review",
        json={"review_status": "false_positive"},
        headers=admin_headers,
    )

    response = client.get("/api/v1/stats")
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 3
    assert body["by_status"]["confirmed"] == 1
    assert body["by_status"]["unreviewed"] == 1
    assert body["by_status"]["false_positive"] == 1
    assert body["with_gps"] == 2
    assert body["without_gps"] == 1
    assert body["avg_confidence"] is not None
    assert body["latest_event_at"]
