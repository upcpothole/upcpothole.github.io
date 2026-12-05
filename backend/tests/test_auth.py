from __future__ import annotations

from app.config import settings
from tests.conftest import ADMIN_CREDENTIALS


def test_login_returns_token(client):
    response = client.post("/api/v1/auth/login", json=ADMIN_CREDENTIALS)
    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["expires_in"] == settings.jwt_expire_hours * 3600


def test_login_wrong_password(client):
    response = client.post(
        "/api/v1/auth/login", json={"username": "admin", "password": "incorrecta"}
    )
    assert response.status_code == 401


def test_login_wrong_user(client):
    response = client.post(
        "/api/v1/auth/login", json={"username": "otro", "password": "test-password"}
    )
    assert response.status_code == 401


def test_admin_endpoint_requires_token(client):
    response = client.get("/api/v1/suggestions")
    assert response.status_code == 401


def test_admin_endpoint_rejects_invalid_token(client):
    response = client.get(
        "/api/v1/suggestions", headers={"Authorization": "Bearer token-invalido"}
    )
    assert response.status_code == 401
