from __future__ import annotations

from sqlalchemy import select

from app.db import SessionLocal
from app.models import AuditLog
from tests.helpers import make_event

API_KEY = {"X-API-Key": "test-ingest-api-key"}


def _create(client, event_uuid: str, **overrides):
    response = client.post(
        "/api/v1/events", json=make_event(event_uuid=event_uuid, **overrides), headers=API_KEY
    )
    assert response.status_code == 201, response.text


def test_geojson_excludes_false_positives(client, admin_headers):
    _create(client, "export-0001")
    _create(client, "export-0002", latitude=-12.1, longitude=-77.1)
    client.patch(
        "/api/v1/events/export-0002/review",
        json={"review_status": "false_positive"},
        headers=admin_headers,
    )

    response = client.get("/api/v1/export/geojson")
    assert response.status_code == 200
    body = response.json()
    assert body["type"] == "FeatureCollection"
    assert len(body["features"]) == 1
    feature = body["features"][0]
    assert feature["geometry"]["type"] == "Point"
    assert feature["geometry"]["coordinates"] == [-77.0428, -12.0464]
    assert feature["properties"]["event_uuid"] == "export-0001"


def test_retraining_export_csv_and_json(client, admin_headers):
    _create(client, "export-0001")
    _create(client, "export-0002")

    csv_response = client.get("/api/v1/export/retraining?format=csv", headers=admin_headers)
    assert csv_response.status_code == 200
    assert csv_response.headers["content-type"].startswith("text/csv")
    assert "event_uuid" in csv_response.text
    assert "export-0001" in csv_response.text
    assert "export-0002" in csv_response.text

    json_response = client.get("/api/v1/export/retraining?format=json", headers=admin_headers)
    assert json_response.status_code == 200
    rows = json_response.json()
    assert len(rows) == 2
    assert {row["event_uuid"] for row in rows} == {"export-0001", "export-0002"}

    db = SessionLocal()
    try:
        actions = db.scalars(select(AuditLog.action)).all()
        assert actions.count("export") == 2
    finally:
        db.close()


def test_retraining_export_requires_admin(client):
    response = client.get("/api/v1/export/retraining")
    assert response.status_code == 401
