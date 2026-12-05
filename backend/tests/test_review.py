from __future__ import annotations

from sqlalchemy import select

from app.db import SessionLocal
from app.models import AuditLog
from tests.helpers import make_event

API_KEY = {"X-API-Key": "test-ingest-api-key"}


def _create(client, event_uuid: str = "review-0001", **overrides):
    response = client.post(
        "/api/v1/events", json=make_event(event_uuid=event_uuid, **overrides), headers=API_KEY
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_review_changes_official_status_and_audits(client, admin_headers):
    _create(client)

    response = client.patch(
        "/api/v1/events/review-0001/review",
        json={
            "review_status": "confirmed",
            "has_missed_pothole": True,
            "review_notes": "Confirmado en campo",
        },
        headers=admin_headers,
    )
    assert response.status_code == 200
    body = response.json()
    assert body["review_status"] == "confirmed"
    assert body["has_missed_pothole"] is True
    assert body["review_notes"] == "Confirmado en campo"
    assert body["reviewed_by"] == "admin"
    assert body["reviewed_at_utc"]

    db = SessionLocal()
    try:
        actions = db.scalars(select(AuditLog.action)).all()
        assert "review" in actions
    finally:
        db.close()


def test_review_requires_admin(client):
    _create(client)
    response = client.patch(
        "/api/v1/events/review-0001/review", json={"review_status": "confirmed"}
    )
    assert response.status_code == 401


def test_false_positive_is_hidden_from_public(client, admin_headers):
    _create(client, event_uuid="review-fp")
    response = client.patch(
        "/api/v1/events/review-fp/review",
        json={"review_status": "false_positive"},
        headers=admin_headers,
    )
    assert response.status_code == 200

    assert client.get("/api/v1/events/review-fp").status_code == 404
    assert client.get("/api/v1/events").json() == []

    admin_list = client.get("/api/v1/events", headers=admin_headers).json()
    assert len(admin_list) == 1
    assert admin_list[0]["review_status"] == "false_positive"

    admin_detail = client.get("/api/v1/events/review-fp", headers=admin_headers)
    assert admin_detail.status_code == 200


def test_manual_report_creates_confirmed_event(client, admin_headers):
    response = client.post(
        "/api/v1/events/manual",
        json={
            "latitude": -12.0776,
            "longitude": -77.0836,
            "review_notes": "Reporte manual sin foto",
        },
        headers=admin_headers,
    )
    assert response.status_code == 201
    body = response.json()
    assert body["origin"] == "manual_report"
    assert body["review_status"] == "confirmed"
    assert body["has_missed_pothole"] is True
    assert body["latitude"] == -12.0776
    assert body["longitude"] == -77.0836
    assert body["event_uuid"].startswith("manual-")


def test_manual_report_rejects_zero_zero(client, admin_headers):
    response = client.post(
        "/api/v1/events/manual",
        json={"latitude": 0, "longitude": 0},
        headers=admin_headers,
    )
    assert response.status_code == 422


def test_delete_demo_requires_flag(client, admin_headers):
    response = client.delete("/api/v1/events/demo", headers=admin_headers)
    # En tests ENABLE_DEMO_SEED=true; la ruta debe funcionar.
    assert response.status_code == 200
    assert response.json()["deleted"] == 0


def test_delete_single_event_requires_admin_and_audits(client, admin_headers):
    _create(client, event_uuid="delete-me-01")

    unauth = client.delete("/api/v1/events/delete-me-01")
    assert unauth.status_code == 401

    deleted = client.delete("/api/v1/events/delete-me-01", headers=admin_headers)
    assert deleted.status_code == 200
    assert deleted.json() == {"deleted": True, "event_uuid": "delete-me-01"}

    assert client.get("/api/v1/events/delete-me-01", headers=admin_headers).status_code == 404
    assert client.delete("/api/v1/events/delete-me-01", headers=admin_headers).status_code == 404

    db = SessionLocal()
    try:
        actions = db.scalars(select(AuditLog.action)).all()
        assert "delete_event" in actions
    finally:
        db.close()
