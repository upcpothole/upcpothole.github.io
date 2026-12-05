"""Funciones puras de geometría, anomalías y tamaño aparente.

Reglas de la web (runbook):
- ``AREA_TOO_LARGE`` > 0.25
- ``AREA_TOO_SMALL`` < 0.0005
- ``ASPECT_EXTREME`` ratio ancho/alto > 6 o < 1/6
- ``OUT_OF_BOUNDS`` si el bbox sale del frame
- ``TOUCHES_BORDER`` si está a menos del 2 % de un borde
- ``bbox_anomaly`` solo con flags geométricos; nunca descarta el evento.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.config import settings

GEOMETRIC_FLAGS = {
    "AREA_TOO_LARGE",
    "AREA_TOO_SMALL",
    "ASPECT_EXTREME",
    "OUT_OF_BOUNDS",
    "TOUCHES_BORDER",
}

SIZE_RANKS = {"unknown": 0, "small": 1, "medium": 2, "large": 3, "very_large": 4}


@dataclass(frozen=True)
class BBoxMetrics:
    width: float
    height: float
    area: float
    ratio: float | None


def compute_bbox_metrics(
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    frame_width: int | None,
    frame_height: int | None,
    fallback_ratio: float | None = None,
) -> BBoxMetrics:
    width = max(0.0, float(x2) - float(x1))
    height = max(0.0, float(y2) - float(y1))
    area = width * height
    if frame_width and frame_height and frame_width > 0 and frame_height > 0:
        ratio = area / (float(frame_width) * float(frame_height))
    else:
        ratio = fallback_ratio
    return BBoxMetrics(width=width, height=height, area=area, ratio=ratio)


def classify_size(ratio: float | None) -> str:
    if ratio is None:
        return "unknown"
    if ratio < settings.size_small_max:
        return "small"
    if ratio < settings.size_medium_max:
        return "medium"
    if ratio <= settings.size_large_max:
        return "large"
    return "very_large"


def size_rank(size_class: str) -> int:
    return SIZE_RANKS.get(size_class, 0)


def anomaly_flags(
    *,
    ratio: float | None,
    width: float,
    height: float,
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    frame_width: int | None,
    frame_height: int | None,
    confidence: float | None,
    latitude: float | None,
    longitude: float | None,
    gps_accuracy_m: float | None,
    gps_age_ms: int | None,
) -> list[str]:
    flags: list[str] = []

    if ratio is not None:
        if ratio > settings.bbox_area_too_large:
            flags.append("AREA_TOO_LARGE")
        if ratio < settings.bbox_area_too_small:
            flags.append("AREA_TOO_SMALL")

    if height > 0 and width > 0:
        aspect = width / height
        if aspect > settings.bbox_aspect_extreme or aspect < (1.0 / settings.bbox_aspect_extreme):
            flags.append("ASPECT_EXTREME")

    if frame_width and frame_height and frame_width > 0 and frame_height > 0:
        if x1 < 0 or y1 < 0 or x2 > frame_width or y2 > frame_height:
            flags.append("OUT_OF_BOUNDS")

        margin_x = frame_width * settings.bbox_border_margin
        margin_y = frame_height * settings.bbox_border_margin
        if (
            x1 < margin_x
            or y1 < margin_y
            or x2 > frame_width - margin_x
            or y2 > frame_height - margin_y
        ):
            flags.append("TOUCHES_BORDER")

    if confidence is not None and confidence < settings.low_confidence:
        flags.append("LOW_CONFIDENCE")

    if latitude is None or longitude is None:
        flags.append("NO_GPS")

    if gps_accuracy_m is not None and gps_accuracy_m > settings.low_gps_accuracy_m:
        flags.append("LOW_GPS_ACCURACY")

    if gps_age_ms is not None and gps_age_ms > settings.gps_stale_ms:
        flags.append("GPS_STALE")

    return flags


def has_geometric_anomaly(flags: list[str]) -> bool:
    return any(flag in GEOMETRIC_FLAGS for flag in flags)
