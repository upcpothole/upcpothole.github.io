from __future__ import annotations

import statistics
from datetime import datetime, timedelta, timezone
from typing import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import PotholeEvent

GPS_SPIKE_WINDOW_SEC = 10.0
GPS_SPIKE_DELTA_KMH = 20.0
GPS_ACCEL_MAX_KMH_PER_SEC = 12.0
GPS_MAX_VALID_KMH = 140.0
GPS_SINGLE_NEIGHBOR_MAX_SEC = 4.0


def _parse_utc(value: str) -> datetime:
    raw = value.strip()
    if raw.endswith(("Z", "z")):
        raw = raw[:-1] + "+00:00"
    parsed = datetime.fromisoformat(raw)
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _group_key(event: PotholeEvent) -> str:
    device = (event.device_id or "").strip()
    if device and device != "unknown":
        return f"dev:{device}"
    source = (event.source_name or "").strip()
    if source and source != "unknown":
        return f"src:{source}"
    return "__default__"


def _is_valid_speed(value: float | None) -> bool:
    return value is not None and 0.0 <= value <= GPS_MAX_VALID_KMH


def apply_speed_filter(events: Sequence[PotholeEvent]) -> int:
    """Detecta picos GPS y asigna speed_clean_kmh/speed_anomaly sin alterar speed_kmh."""
    groups: dict[str, list[tuple[datetime, PotholeEvent]]] = {}
    for event in events:
        try:
            ts = _parse_utc(event.created_at_utc)
        except ValueError:
            if event.speed_kmh is not None:
                event.speed_clean_kmh = round(event.speed_kmh, 1)
            event.speed_anomaly = False
            event.speed_anomaly_reason = None
            continue
        groups.setdefault(_group_key(event), []).append((ts, event))

    anomalies_found = 0

    for items in groups.values():
        items.sort(key=lambda pair: (pair[0], pair[1].id or 0))
        n = len(items)

        for idx, (ts_i, ev_i) in enumerate(items):
            raw = ev_i.speed_kmh
            if raw is None:
                ev_i.speed_clean_kmh = None
                ev_i.speed_anomaly = False
                ev_i.speed_anomaly_reason = None
                continue

            # Recolectar vecinos con velocidad válida dentro de la ventana temporal.
            neighbors: list[tuple[float, datetime, float]] = []
            for jdx, (ts_j, ev_j) in enumerate(items):
                if jdx == idx:
                    continue
                if not _is_valid_speed(ev_j.speed_kmh):
                    continue
                dt = abs((ts_j - ts_i).total_seconds())
                if dt <= GPS_SPIKE_WINDOW_SEC:
                    neighbors.append((dt, ts_j, float(ev_j.speed_kmh)))

            if raw < 0.0 or raw > GPS_MAX_VALID_KMH:
                ev_i.speed_anomaly = True
                ev_i.speed_anomaly_reason = "out_of_range"
                ev_i.speed_clean_kmh = (
                    round(statistics.median(v for _, _, v in neighbors), 1)
                    if neighbors
                    else None
                )
                anomalies_found += 1
                continue

            if len(neighbors) >= 2:
                window_med = statistics.median([raw, *(v for _, _, v in neighbors)])
                if abs(raw - window_med) > GPS_SPIKE_DELTA_KMH:
                    neighbors_med = statistics.median(v for _, _, v in neighbors)
                    has_before = any(
                        ts_j < ts_i and abs(v - window_med) <= GPS_SPIKE_DELTA_KMH
                        for _, ts_j, v in neighbors
                    )
                    has_after = any(
                        ts_j > ts_i and abs(v - window_med) <= GPS_SPIKE_DELTA_KMH
                        for _, ts_j, v in neighbors
                    )
                    if has_before and has_after:
                        ev_i.speed_anomaly = True
                        ev_i.speed_anomaly_reason = "isolated_spike"
                        ev_i.speed_clean_kmh = round(neighbors_med, 1)
                        anomalies_found += 1
                        continue
                    dt_nearest, _, v_nearest = min(neighbors, key=lambda item: item[0])
                    rate = abs(raw - v_nearest) / max(dt_nearest, 0.5)
                    if rate > GPS_ACCEL_MAX_KMH_PER_SEC:
                        ev_i.speed_anomaly = True
                        ev_i.speed_anomaly_reason = "accel_jump"
                        ev_i.speed_clean_kmh = round(neighbors_med, 1)
                        anomalies_found += 1
                        continue

            elif len(neighbors) == 1:
                dt, _, v_neighbor = neighbors[0]
                rate = abs(raw - v_neighbor) / max(dt, 0.5)
                if (
                    dt <= GPS_SINGLE_NEIGHBOR_MAX_SEC
                    and abs(raw - v_neighbor) > GPS_SPIKE_DELTA_KMH
                    and rate > GPS_ACCEL_MAX_KMH_PER_SEC
                ):
                    ev_i.speed_anomaly = True
                    ev_i.speed_anomaly_reason = "accel_jump"
                    ev_i.speed_clean_kmh = round(v_neighbor, 1)
                    anomalies_found += 1
                    continue

            ev_i.speed_anomaly = False
            ev_i.speed_anomaly_reason = None
            ev_i.speed_clean_kmh = round(raw, 1)

    return anomalies_found


def filter_recent_context(db: Session, new_events: Sequence[PotholeEvent]) -> int:
    """Evalúa eventos nuevos junto con su ventana reciente (±10 s) en la DB."""
    if not new_events:
        return 0
    timestamps = [_parse_utc(ev.created_at_utc) for ev in new_events]
    min_ts = (min(timestamps) - timedelta(seconds=GPS_SPIKE_WINDOW_SEC)).isoformat()
    max_ts = (max(timestamps) + timedelta(seconds=GPS_SPIKE_WINDOW_SEC)).isoformat()

    existing = db.scalars(
        select(PotholeEvent).where(
            PotholeEvent.created_at_utc >= min_ts,
            PotholeEvent.created_at_utc <= max_ts,
        )
    ).all()

    by_uuid = {ev.event_uuid: ev for ev in existing}
    for ev in new_events:
        by_uuid[ev.event_uuid] = ev

    return apply_speed_filter(list(by_uuid.values()))


def recalculate_all_speeds(db: Session) -> tuple[int, int]:
    """Recalcula speed_clean_kmh y speed_anomaly sobre todos los eventos en DB."""
    events = db.scalars(
        select(PotholeEvent).order_by(PotholeEvent.created_at_utc.asc(), PotholeEvent.id.asc())
    ).all()
    anomalies = apply_speed_filter(events)
    db.commit()
    return len(events), anomalies
