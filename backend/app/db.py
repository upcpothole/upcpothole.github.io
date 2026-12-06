from __future__ import annotations

import pathlib

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import settings


class Base(DeclarativeBase):
    pass


def _ensure_sqlite_directory(database_url: str) -> None:
    """Crea el directorio de la DB si la URL es SQLite relativa/absoluta."""
    if not database_url.startswith("sqlite"):
        return
    raw_path = database_url.split("sqlite:///", 1)[-1]
    if raw_path in {"", ":memory:"}:
        return
    path = pathlib.Path(raw_path)
    if not path.is_absolute():
        path = pathlib.Path.cwd() / path
    path.parent.mkdir(parents=True, exist_ok=True)


def configure_sqlite(target: Engine) -> None:
    """Aplica PRAGMAs a cada conexión SQLite (WAL, FKs, busy timeout)."""

    @event.listens_for(target, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):  # pragma: no cover - driver hook
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA busy_timeout=5000")
        finally:
            cursor.close()


_ensure_sqlite_directory(settings.database_url)

connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(settings.database_url, connect_args=connect_args, future=True)
configure_sqlite(engine)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_speed_columns() -> None:
    """Añade columnas de filtro de velocidad si la DB ya existía antes del cambio."""
    inspector = inspect(engine)
    if not inspector.has_table("pothole_events"):
        return
    existing = {col["name"] for col in inspector.get_columns("pothole_events")}
    migrations = {
        "speed_clean_kmh": "ALTER TABLE pothole_events ADD COLUMN speed_clean_kmh FLOAT",
        "speed_anomaly": "ALTER TABLE pothole_events ADD COLUMN speed_anomaly BOOLEAN NOT NULL DEFAULT 0",
        "speed_anomaly_reason": "ALTER TABLE pothole_events ADD COLUMN speed_anomaly_reason VARCHAR(32)",
    }
    missing = [sql for col, sql in migrations.items() if col not in existing]
    if not missing:
        return
    with engine.begin() as conn:
        for sql in missing:
            conn.execute(text(sql))


def create_all() -> None:
    # Importa los modelos para registrarlos en Base.metadata.
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _ensure_speed_columns()
