from __future__ import annotations

from datetime import datetime, timedelta, timezone

from tests.helpers import make_event

API_KEY = {"X-API-Key": "test-ingest-api-key"}


def _ts(offset_sec: float) -> str:
    base = datetime(2026, 12, 6, 14, 0, 0, tzinfo=timezone.utc)
    return (base + timedelta(seconds=offset_sec)).isoformat()


def test_real_sequence_filters_double_spike_via_batch_and_stats(client, admin_headers):
    # Secuencia real reportada en PLAN_WEB_FILTRO_VELOCIDAD_GPS.md
    sequence = [
        (0.0, 11.0),
        (2.0, 12.8),
        (4.0, 13.3),
        (6.4, 50.2),
        (8.0, 50.2),
        (10.0, 14.7),
        (12.0, 14.7),
    ]
    # Enviar desordenado para verificar que batch ordena por created_at_utc
    payload = [
        make_event(
            event_uuid=f"spd-seq-{idx:02d}",
            created_at_utc=_ts(sec),
            speed_kmh=spd,
        )
        for idx, (sec, spd) in reversed(list(enumerate(sequence)))
    ]

    resp = client.post("/api/v1/events/batch", json={"events": payload}, headers=admin_headers)
    assert resp.status_code == 200, resp.text
    assert resp.json()["inserted"] == 7

    events = {
        ev["event_uuid"]: ev
        for ev in client.get("/api/v1/events?limit=50").json()
    }

    for spike_uuid in ("spd-seq-03", "spd-seq-04"):
        ev = events[spike_uuid]
        assert ev["speed_kmh"] == 50.2
        assert ev["speed_anomaly"] is True
        assert ev["speed_anomaly_reason"] == "isolated_spike"
        assert ev["speed_clean_kmh"] is not None
        assert 12.5 <= ev["speed_clean_kmh"] <= 15.0

    for normal_uuid in ("spd-seq-00", "spd-seq-01", "spd-seq-02", "spd-seq-05", "spd-seq-06"):
        ev = events[normal_uuid]
        assert ev["speed_anomaly"] is False
        assert ev["speed_anomaly_reason"] is None
        assert ev["speed_clean_kmh"] == ev["speed_kmh"]

    stats = client.get("/api/v1/stats").json()
    assert stats["speed_anomalies_count"] == 2
    assert stats["max_speed_kmh"] <= 15.0


def test_realtime_ingest_detects_accel_jump_and_out_of_range(client, admin_headers):
    r1 = client.post(
        "/api/v1/events",
        json=make_event(event_uuid="rt-spd-01", created_at_utc=_ts(0.0), speed_kmh=13.3),
        headers=API_KEY,
    )
    assert r1.status_code == 201

    r2 = client.post(
        "/api/v1/events",
        json=make_event(event_uuid="rt-spd-02", created_at_utc=_ts(2.4), speed_kmh=50.2),
        headers=API_KEY,
    )
    assert r2.status_code == 201

    ev2 = client.get("/api/v1/events/rt-spd-02").json()
    assert ev2["speed_kmh"] == 50.2
    assert ev2["speed_anomaly"] is True
    assert ev2["speed_anomaly_reason"] == "accel_jump"
    assert ev2["speed_clean_kmh"] == 13.3

    r3 = client.post(
        "/api/v1/events",
        json=make_event(event_uuid="rt-spd-03", created_at_utc=_ts(30.0), speed_kmh=195.0),
        headers=API_KEY,
    )
    assert r3.status_code == 201
    ev3 = client.get("/api/v1/events/rt-spd-03").json()
    assert ev3["speed_anomaly"] is True
    assert ev3["speed_anomaly_reason"] == "out_of_range"
    assert ev3["speed_clean_kmh"] is None


def test_admin_recalculate_speeds_endpoint(client, admin_headers):
    unauth = client.post("/api/v1/admin/recalculate-speeds")
    assert unauth.status_code == 401

    for uuid_val, sec, spd in (("rec-spd-01", 0.0, 14.0), ("rec-spd-02", 2.0, 52.0), ("rec-spd-03", 4.0, 14.5)):
        r = client.post(
            "/api/v1/events",
            json=make_event(event_uuid=uuid_val, created_at_utc=_ts(sec), speed_kmh=spd),
            headers=API_KEY,
        )
        assert r.status_code == 201, r.text

    resp = client.post("/api/v1/admin/recalculate-speeds", headers=admin_headers)
    assert resp.status_code == 200
    assert resp.json() == {"processed": 3, "anomalies_found": 1}


def test_motorcycle_acceleration_and_braking_not_flagged(client):
    # Aceleración (12 -> 36 km/h en 3 s = 8 km/h/s) y frenada (36 -> 12 en 2.5 s = 9.6 km/h/s)
    # son normales en moto (<= 12 km/h/s) y no deben marcarse como anomalía.
    for uuid_val, sec, spd in (("moto-acc-01", 0.0, 12.0), ("moto-acc-02", 3.0, 36.0)):
        r = client.post(
            "/api/v1/events",
            json=make_event(event_uuid=uuid_val, created_at_utc=_ts(sec), speed_kmh=spd),
            headers=API_KEY,
        )
        assert r.status_code == 201

    ev2 = client.get("/api/v1/events/moto-acc-02").json()
    assert ev2["speed_anomaly"] is False
    assert ev2["speed_clean_kmh"] == 36.0
