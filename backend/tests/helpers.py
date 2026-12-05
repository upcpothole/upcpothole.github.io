from __future__ import annotations


def make_event(event_uuid: str = "test-0001", **overrides) -> dict:
    payload = {
        "schema_version": 1,
        "event_uuid": event_uuid,
        "created_at_utc": "2026-12-01T10:00:00+00:00",
        "session_id": "session-1",
        "track_id": 1,
        "class_name": "pothole",
        "confidence": 0.9,
        "x1": 100.0,
        "y1": 100.0,
        "x2": 300.0,
        "y2": 250.0,
        "frame_width": 1920,
        "frame_height": 1080,
        "source_name": "imx296_camera",
        "frame_index": 10,
        "latitude": -12.0464,
        "longitude": -77.0428,
        "gps_fix_type": 2,
        "gps_accuracy_m": 4.0,
        "gps_age_ms": 300,
        "gps_source": "gps",
        "speed_kmh": 30.0,
        "speed_source": "gps",
        "device_id": "rpi5-01",
        "model_name": "yolov8n",
        "model_version": "test",
    }
    payload.update(overrides)
    return payload
