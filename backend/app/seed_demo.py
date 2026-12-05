"""Seed demo: 15 eventos ficticios con GPS en Lima.

Solo para desarrollo. Se ejecuta manualmente:

    python -m app.seed_demo
    python -m app.seed_demo --reset

No se ejecuta al arrancar la API. Se niega a correr con APP_ENV=production.
"""

from __future__ import annotations

import argparse
import sys
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select

from app.config import settings
from app.db import SessionLocal, create_all
from app.models import PotholeEvent
from app.schemas import EventIn
from app.services.events import create_event_from_payload

FRAME_WIDTH = 1920
FRAME_HEIGHT = 1080

# event_uuid, lat, lon, estado, confianza, x1, y1, x2, y2, velocidad, nota
DEMO_EVENTS = [
    ("demo-0001", -12.0764, -77.0934, "confirmed", 0.91, 600, 400, 880, 622, 24, "Bache profundo, carril derecho"),
    ("demo-0002", -12.0770, -77.0820, "confirmed", 0.84, 500, 450, 660, 580, 30, None),
    ("demo-0003", -12.0910, -77.0700, "unreviewed", 0.62, 400, 500, 480, 578, 35, None),
    ("demo-0004", -12.0740, -77.0630, "confirmed", 0.78, 500, 450, 660, 580, 28, None),
    ("demo-0005", -12.0850, -77.0350, "repaired", 0.88, 600, 400, 880, 622, 22, "Reparado parcialmente"),
    ("demo-0006", -12.0975, -77.0365, "confirmed", 0.73, 400, 500, 480, 578, 40, None),
    ("demo-0007", -12.1211, -77.0297, "unreviewed", 0.67, 500, 450, 660, 580, 32, None),
    ("demo-0008", -12.1460, -77.0206, "confirmed", 0.93, 700, 300, 1160, 660, 18, "Bache grande en la vía"),
    ("demo-0009", -12.1050, -76.9950, "repaired", 0.81, 500, 450, 660, 580, 26, "Municipalidad lo tapó"),
    ("demo-0010", -12.1450, -76.9950, "unreviewed", 0.59, 400, 500, 480, 578, 38, None),
    ("demo-0011", -12.0464, -77.0428, "confirmed", 0.86, 500, 450, 660, 580, 20, None),
    ("demo-0012", -12.0566, -77.1181, "false_positive", 0.55, 400, 500, 480, 578, 34, "Alcantarilla, no bache"),
    ("demo-0013", -12.1750, -77.0150, "confirmed", 0.90, 600, 400, 880, 622, 25, None),
    ("demo-0014", -12.0810, -76.9450, "unreviewed", 0.64, 500, 450, 660, 580, 42, None),
    ("demo-0015", -12.0740, -77.0480, "confirmed", 0.76, 400, 500, 480, 578, 29, "Falta bache a la derecha"),
]


def build_event(row: tuple, index: int) -> EventIn:
    uuid, lat, lon, _status, confidence, x1, y1, x2, y2, speed, _note = row
    created = datetime.now(timezone.utc) - timedelta(days=14 - index, hours=index % 6)
    created_iso = created.replace(microsecond=0).isoformat()
    return EventIn(
        schema_version=1,
        event_uuid=uuid,
        created_at_utc=created_iso,
        session_id="demo-seed-2026-12",
        track_id=index + 1,
        class_name="pothole",
        confidence=confidence,
        x1=float(x1),
        y1=float(y1),
        x2=float(x2),
        y2=float(y2),
        frame_width=FRAME_WIDTH,
        frame_height=FRAME_HEIGHT,
        bbox_area_ratio=None,
        source_name="demo_seed",
        frame_index=1000 + index * 37,
        latitude=lat,
        longitude=lon,
        gps_fix_type=2,
        gps_accuracy_m=3.0 + (index % 6),
        gps_age_ms=200 + (index % 6) * 100,
        gps_source="gps",
        speed_kmh=float(speed),
        speed_source="gps",
        device_id="demo-seed",
        model_name="yolov8n",
        model_version="demo",
        first_seen_at_utc=(created - timedelta(seconds=1)).replace(microsecond=0).isoformat(),
        last_seen_at_utc=(created + timedelta(seconds=1)).replace(microsecond=0).isoformat(),
        frame_count=3,
        detection_count=3,
    )


def seed(reset: bool = False) -> int:
    if settings.is_production:
        raise SystemExit("Seed demo bloqueado: APP_ENV=production.")

    create_all()
    db = SessionLocal()
    inserted = 0
    skipped = 0
    try:
        if reset:
            deleted = db.execute(delete(PotholeEvent).where(PotholeEvent.origin == "demo"))
            print(f"Eliminados {deleted.rowcount or 0} eventos demo previos.")

        for index, row in enumerate(DEMO_EVENTS):
            uuid, _lat, _lon, review_status, _confidence, *_rest = row
            existing = db.scalar(select(PotholeEvent).where(PotholeEvent.event_uuid == uuid))
            if existing:
                skipped += 1
                continue

            payload = build_event(row, index)
            received = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
            event = create_event_from_payload(payload, origin="demo", received_at_utc=received)
            note = row[10]
            event.review_status = review_status
            event.review_notes = note
            event.has_missed_pothole = uuid == "demo-0015"
            if review_status != "unreviewed":
                event.reviewed_at_utc = (
                    datetime.fromisoformat(payload.created_at_utc) + timedelta(hours=1)
                ).replace(microsecond=0).isoformat()
                event.reviewed_by = "admin"
            db.add(event)
            inserted += 1

        db.commit()
    finally:
        db.close()

    print(f"Seed demo: {inserted} insertados, {skipped} ya existían. Total objetivo: {len(DEMO_EVENTS)}.")
    print("Borrar con: python -m app.seed_demo --reset  (o DELETE FROM pothole_events WHERE origin='demo').")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Seed demo de Pothole Edge Web")
    parser.add_argument("--reset", action="store_true", help="Borra primero los eventos origin='demo'")
    args = parser.parse_args(argv)
    return seed(reset=args.reset)


if __name__ == "__main__":
    sys.exit(main())
