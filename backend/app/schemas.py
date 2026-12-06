from __future__ import annotations

import math
import re
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.bbox import (
    anomaly_flags,
    classify_size,
    compute_bbox_metrics,
    has_geometric_anomaly,
    size_rank,
)

EVENT_UUID_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")

ReviewStatus = Literal["unreviewed", "confirmed", "false_positive", "repaired"]
SuggestedStatus = Literal["confirmed", "repaired", "not_a_pothole"]


def normalize_utc(value: str) -> str:
    """Normaliza un ISO 8601 con offset a UTC. Rechaza datetimes sin zona."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError("se requiere una fecha ISO 8601 con offset")
    raw = value.strip()
    if raw.endswith(("Z", "z")):
        raw = raw[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError as exc:
        raise ValueError("fecha ISO 8601 inválida") from exc
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError("la fecha debe incluir offset (por ejemplo +00:00)")
    return parsed.astimezone(timezone.utc).isoformat()


def clamp_confidence(value: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return 0.0
    if math.isnan(number) or math.isinf(number):
        return 0.0
    return max(0.0, min(1.0, number))


class EventIn(BaseModel):
    """Contrato canónico del evento (RPi -> web).

    Los campos derivados que envíe el cliente se recalculan en el servidor.
    """

    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    schema_version: int = Field(default=1, ge=0)
    event_uuid: str
    created_at_utc: str
    session_id: str = Field(min_length=1, max_length=64)
    track_id: int | None = None
    class_name: str = "pothole"
    confidence: float

    x1: float
    y1: float
    x2: float
    y2: float
    frame_width: int | None = Field(default=None, gt=0)
    frame_height: int | None = Field(default=None, gt=0)

    bbox_width_px: float | None = None
    bbox_height_px: float | None = None
    bbox_area_px: float | None = None
    bbox_area_ratio: float | None = None
    bbox_anomaly: bool | None = None
    bbox_anomaly_flags: str | None = None
    size_class: str | None = None
    size_rank: int | None = None

    source_name: str = "unknown"
    frame_index: int | None = None

    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    gps_fix_type: int | None = Field(default=None, ge=0, le=3)
    gps_accuracy_m: float | None = Field(default=None, ge=0)
    gps_age_ms: int | None = Field(default=None, ge=0)
    gps_source: Literal["gps", "interpolated", "none"] = "none"
    speed_kmh: float | None = Field(default=None, ge=0)
    speed_source: Literal["gps", "obd", "none"] = "none"

    device_id: str = "unknown"
    model_name: str | None = None
    model_version: str | None = None
    conf_threshold: float | None = None
    iou_threshold: float | None = None
    first_seen_at_utc: str | None = None
    last_seen_at_utc: str | None = None
    frame_count: int | None = Field(default=None, ge=0)
    detection_count: int | None = Field(default=None, ge=0)

    @field_validator("event_uuid")
    @classmethod
    def _validate_uuid(cls, value: str) -> str:
        if not EVENT_UUID_RE.match(value):
            raise ValueError("event_uuid debe cumplir ^[A-Za-z0-9_-]{8,64}$")
        return value

    @field_validator("confidence", mode="before")
    @classmethod
    def _clamp_confidence(cls, value):
        return clamp_confidence(value)

    @field_validator("created_at_utc")
    @classmethod
    def _normalize_created_at(cls, value: str) -> str:
        return normalize_utc(value)

    @field_validator("first_seen_at_utc", "last_seen_at_utc")
    @classmethod
    def _normalize_optional_times(cls, value: str | None) -> str | None:
        return normalize_utc(value) if value else None

    @model_validator(mode="after")
    def _derive_geometry_and_gps(self) -> "EventIn":
        if self.x2 <= self.x1:
            raise ValueError("x2 debe ser mayor que x1")
        if self.y2 <= self.y1:
            raise ValueError("y2 debe ser mayor que y1")

        # (0,0) se trata como "sin GPS".
        if self.latitude == 0 and self.longitude == 0:
            self.latitude = None
            self.longitude = None
        if self.latitude is None or self.longitude is None:
            self.latitude = None
            self.longitude = None

        metrics = compute_bbox_metrics(
            self.x1,
            self.y1,
            self.x2,
            self.y2,
            self.frame_width,
            self.frame_height,
            self.bbox_area_ratio,
        )
        self.bbox_width_px = metrics.width
        self.bbox_height_px = metrics.height
        self.bbox_area_px = metrics.area
        self.bbox_area_ratio = metrics.ratio

        flags = anomaly_flags(
            ratio=self.bbox_area_ratio,
            width=metrics.width,
            height=metrics.height,
            x1=self.x1,
            y1=self.y1,
            x2=self.x2,
            y2=self.y2,
            frame_width=self.frame_width,
            frame_height=self.frame_height,
            confidence=self.confidence,
            latitude=self.latitude,
            longitude=self.longitude,
            gps_accuracy_m=self.gps_accuracy_m,
            gps_age_ms=self.gps_age_ms,
        )
        self.bbox_anomaly = has_geometric_anomaly(flags)
        self.bbox_anomaly_flags = ",".join(flags)

        derived_size = classify_size(self.bbox_area_ratio)
        self.size_class = derived_size
        self.size_rank = size_rank(derived_size)

        self.class_name = (self.class_name or "pothole").strip().lower()
        if self.latitude is None:
            self.gps_source = "none"
        elif self.gps_source == "none":
            self.gps_source = "gps"
        if self.speed_kmh is None:
            self.speed_source = "none"
        return self


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_uuid: str
    schema_version: int
    created_at_utc: str
    received_at_utc: str
    origin: str
    device_id: str | None = None
    session_id: str | None = None
    track_id: int | None = None
    class_name: str
    confidence: float
    x1: float
    y1: float
    x2: float
    y2: float
    frame_width: int | None = None
    frame_height: int | None = None
    bbox_width_px: float | None = None
    bbox_height_px: float | None = None
    bbox_area_px: float | None = None
    bbox_area_ratio: float | None = None
    bbox_anomaly: bool
    bbox_anomaly_flags: str
    size_class: str
    size_rank: int
    source_name: str | None = None
    frame_index: int | None = None
    latitude: float | None = None
    longitude: float | None = None
    gps_fix_type: int | None = None
    gps_accuracy_m: float | None = None
    gps_age_ms: int | None = None
    gps_source: str
    speed_kmh: float | None = None
    speed_source: str
    speed_clean_kmh: float | None = None
    speed_anomaly: bool = False
    speed_anomaly_reason: str | None = None
    model_name: str | None = None
    model_version: str | None = None
    conf_threshold: float | None = None
    iou_threshold: float | None = None
    first_seen_at_utc: str | None = None
    last_seen_at_utc: str | None = None
    frame_count: int | None = None
    detection_count: int | None = None
    review_status: str
    has_missed_pothole: bool
    review_notes: str | None = None
    reviewed_at_utc: str | None = None
    reviewed_by: str | None = None
    suggestions_pending: int = 0
    suggestions_accepted: int = 0
    suggestions_rejected: int = 0


class BatchIn(BaseModel):
    events: list[EventIn] = Field(min_length=1)

    @field_validator("events")
    @classmethod
    def _enforce_batch_size(cls, value: list[EventIn]) -> list[EventIn]:
        from app.config import settings

        if len(value) > settings.max_batch_size:
            raise ValueError(f"máximo {settings.max_batch_size} eventos por lote")
        return value


class BatchError(BaseModel):
    event_uuid: str
    reason: str


class BatchOut(BaseModel):
    inserted: int
    skipped_existing: int
    skipped_no_gps: int
    errors: list[BatchError]


class CheckExistingIn(BaseModel):
    event_uuids: list[str] = Field(min_length=1, max_length=2000)


class CheckExistingOut(BaseModel):
    existing: list[str]


class ReviewIn(BaseModel):
    review_status: ReviewStatus
    has_missed_pothole: bool | None = None
    review_notes: str | None = Field(default=None, max_length=2000)


class ManualReportIn(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    review_notes: str | None = Field(default=None, max_length=2000)
    created_at_utc: str | None = None

    @field_validator("created_at_utc")
    @classmethod
    def _normalize_created_at(cls, value: str | None) -> str | None:
        return normalize_utc(value) if value else None

    @model_validator(mode="after")
    def _reject_zero_zero(self) -> "ManualReportIn":
        if self.latitude == 0 and self.longitude == 0:
            raise ValueError("(0,0) no es una ubicación válida")
        return self


class SuggestionIn(BaseModel):
    suggested_status: SuggestedStatus
    note: str | None = Field(default=None, max_length=500)
    website: str | None = Field(default=None, max_length=100)  # honeypot


class SuggestionModerationIn(BaseModel):
    status: Literal["accepted", "rejected"]


class SuggestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_uuid: str
    suggested_status: str
    note: str | None = None
    created_at_utc: str
    status: str
    moderated_at_utc: str | None = None
    moderated_by: str | None = None


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
