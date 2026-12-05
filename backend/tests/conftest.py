from __future__ import annotations

import os
import tempfile
from pathlib import Path

from argon2 import PasswordHasher

TEST_DB = Path(tempfile.mkdtemp(prefix="pothole-test-")) / "test.db"

os.environ["APP_ENV"] = "development"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["JWT_SECRET"] = "test-jwt-secret-not-for-production"
os.environ["JWT_EXPIRE_HOURS"] = "8"
os.environ["ADMIN_USER"] = "admin"
os.environ["ADMIN_PASSWORD_HASH"] = PasswordHasher(
    time_cost=1, memory_cost=8192, parallelism=1
).hash("test-password")
os.environ["INGEST_API_KEY"] = "test-ingest-api-key"
os.environ["IP_HASH_SALT"] = "test-ip-salt"
os.environ["CORS_ORIGINS"] = (
    "https://upcpothole.github.io,http://localhost:5173,http://127.0.0.1:5173"
)
os.environ["ENABLE_DEMO_SEED"] = "true"
os.environ["RATE_LIMIT_ENABLED"] = "false"

import pytest
from fastapi.testclient import TestClient

from app.db import Base, engine
from app.main import app
from app.rate_limit import limiter

ADMIN_CREDENTIALS = {"username": "admin", "password": "test-password"}
API_KEY_HEADERS = {"X-API-Key": "test-ingest-api-key"}


@pytest.fixture(autouse=True)
def clean_database():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    limiter.enabled = False
    if hasattr(limiter, "reset"):
        limiter.reset()
    yield


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def admin_headers(client):
    response = client.post("/api/v1/auth/login", json=ADMIN_CREDENTIALS)
    assert response.status_code == 200, response.text
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
