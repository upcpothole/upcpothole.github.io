from __future__ import annotations

from tests.helpers import make_event


def test_batch_requires_admin(client):
    response = client.post("/api/v1/events/batch", json={"events": [make_event()]})
    assert response.status_code == 401


def test_batch_rejects_more_than_50(client, admin_headers):
    events = [make_event(event_uuid=f"batch-{index:04d}") for index in range(51)]
    response = client.post(
        "/api/v1/events/batch", json={"events": events}, headers=admin_headers
    )
    assert response.status_code == 422


def test_batch_omits_no_gps_and_skips_existing(client, admin_headers):
    events = [
        make_event(event_uuid="batch-0001"),
        make_event(event_uuid="batch-0002", latitude=-12.1, longitude=-77.1),
        make_event(event_uuid="batch-0003", latitude=None, longitude=None),
    ]
    response = client.post(
        "/api/v1/events/batch", json={"events": events}, headers=admin_headers
    )
    assert response.status_code == 200
    body = response.json()
    assert body["inserted"] == 2
    assert body["skipped_existing"] == 0
    assert body["skipped_no_gps"] == 1
    assert body["errors"] == []

    # Nada sin GPS se escribió.
    assert client.get("/api/v1/events", params={"only_with_gps": "false"}).headers[
        "x-total-count"
    ] == "2"

    repeat = client.post(
        "/api/v1/events/batch", json={"events": events}, headers=admin_headers
    )
    assert repeat.status_code == 200
    assert repeat.json()["inserted"] == 0
    assert repeat.json()["skipped_existing"] == 2
    assert repeat.json()["skipped_no_gps"] == 1


def test_check_existing(client, admin_headers):
    client.post(
        "/api/v1/events/batch",
        json={"events": [make_event(event_uuid="batch-0001")]},
        headers=admin_headers,
    )
    response = client.post(
        "/api/v1/events/check-existing",
        json={"event_uuids": ["batch-0001", "batch-9999"]},
        headers=admin_headers,
    )
    assert response.status_code == 200
    assert response.json() == {"existing": ["batch-0001"]}


def test_check_existing_requires_admin(client):
    response = client.post(
        "/api/v1/events/check-existing", json={"event_uuids": ["batch-0001"]}
    )
    assert response.status_code == 401
