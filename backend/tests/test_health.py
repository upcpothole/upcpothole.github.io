from __future__ import annotations

from app.config import settings


def test_health(client):
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["db"] == "ok"
    assert body["events_count"] == 0


def test_root(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["photos"] is False


def test_cors_allows_github_pages(client):
    response = client.options(
        "/api/v1/events",
        headers={
            "Origin": "https://upcpothole.github.io",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "https://upcpothole.github.io"


def test_body_size_limit(client):
    big = b'{"x":"' + b"a" * (settings.max_body_bytes + 10) + b'"}'
    response = client.post(
        "/api/v1/events",
        content=big,
        headers={"Content-Type": "application/json", "X-API-Key": "test-ingest-api-key"},
    )
    assert response.status_code == 413
