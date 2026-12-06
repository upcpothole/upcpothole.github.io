from __future__ import annotations

from sqlalchemy import (
    Boolean,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class PotholeEvent(Base):
    __tablename__ = "pothole_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    event_uuid: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    schema_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at_utc: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    received_at_utc: Mapped[str] = mapped_column(String(40), nullable=False)

    origin: Mapped[str] = mapped_column(String(20), nullable=False, default="rpi_live")
    device_id: Mapped[str | None] = mapped_column(String(64))
    session_id: Mapped[str | None] = mapped_column(String(64))
    track_id: Mapped[int | None] = mapped_column(Integer)
    class_name: Mapped[str] = mapped_column(String(32), nullable=False, default="pothole")
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)

    x1: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    y1: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    x2: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    y2: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    frame_width: Mapped[int | None] = mapped_column(Integer)
    frame_height: Mapped[int | None] = mapped_column(Integer)
    bbox_width_px: Mapped[float | None] = mapped_column(Float)
    bbox_height_px: Mapped[float | None] = mapped_column(Float)
    bbox_area_px: Mapped[float | None] = mapped_column(Float)
    bbox_area_ratio: Mapped[float | None] = mapped_column(Float)
    bbox_anomaly: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    bbox_anomaly_flags: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    size_class: Mapped[str] = mapped_column(String(20), nullable=False, default="unknown", index=True)
    size_rank: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    source_name: Mapped[str | None] = mapped_column(String(128))
    frame_index: Mapped[int | None] = mapped_column(Integer)

    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    gps_fix_type: Mapped[int | None] = mapped_column(Integer)
    gps_accuracy_m: Mapped[float | None] = mapped_column(Float)
    gps_age_ms: Mapped[int | None] = mapped_column(Integer)
    gps_source: Mapped[str] = mapped_column(String(20), nullable=False, default="none")
    speed_kmh: Mapped[float | None] = mapped_column(Float)
    speed_source: Mapped[str] = mapped_column(String(20), nullable=False, default="none")
    speed_clean_kmh: Mapped[float | None] = mapped_column(Float)
    speed_anomaly: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    speed_anomaly_reason: Mapped[str | None] = mapped_column(String(32))

    model_name: Mapped[str | None] = mapped_column(String(64))
    model_version: Mapped[str | None] = mapped_column(String(64))
    conf_threshold: Mapped[float | None] = mapped_column(Float)
    iou_threshold: Mapped[float | None] = mapped_column(Float)

    first_seen_at_utc: Mapped[str | None] = mapped_column(String(40))
    last_seen_at_utc: Mapped[str | None] = mapped_column(String(40))
    frame_count: Mapped[int | None] = mapped_column(Integer)
    detection_count: Mapped[int | None] = mapped_column(Integer)

    review_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="unreviewed", index=True
    )
    has_missed_pothole: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    review_notes: Mapped[str | None] = mapped_column(Text)
    reviewed_at_utc: Mapped[str | None] = mapped_column(String(40))
    reviewed_by: Mapped[str | None] = mapped_column(String(64))

    legacy_json: Mapped[str | None] = mapped_column(Text)

    suggestions: Mapped[list["EventSuggestion"]] = relationship(
        back_populates="event",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    __table_args__ = (
        Index("ix_events_lat_lon", "latitude", "longitude"),
        Index("ix_events_origin_created", "origin", "created_at_utc"),
    )


class EventSuggestion(Base):
    __tablename__ = "event_suggestions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    event_uuid: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("pothole_events.event_uuid", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    suggested_status: Mapped[str] = mapped_column(String(20), nullable=False)
    note: Mapped[str | None] = mapped_column(Text)
    anon_hash: Mapped[str | None] = mapped_column(String(64))
    ip_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    user_agent_hash: Mapped[str | None] = mapped_column(String(64))
    created_at_utc: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    dedupe_day: Mapped[str] = mapped_column(String(10), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending", index=True)
    moderated_at_utc: Mapped[str | None] = mapped_column(String(40))
    moderated_by: Mapped[str | None] = mapped_column(String(64))

    event: Mapped[PotholeEvent] = relationship(back_populates="suggestions")

    __table_args__ = (
        UniqueConstraint("event_uuid", "ip_hash", "dedupe_day", name="uq_suggestion_event_ip_day"),
    )


class AuditLog(Base):
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    actor: Mapped[str] = mapped_column(String(64), nullable=False)
    action: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    entity: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_id: Mapped[str | None] = mapped_column(String(64))
    details_json: Mapped[str | None] = mapped_column(Text)
    created_at_utc: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
