from __future__ import annotations

import pytest

from app.bbox import (
    anomaly_flags,
    classify_size,
    compute_bbox_metrics,
    has_geometric_anomaly,
    size_rank,
)


def test_size_classes_and_ranks():
    assert classify_size(None) == "unknown"
    assert classify_size(0.001) == "small"
    assert classify_size(0.005) == "medium"
    assert classify_size(0.019) == "medium"
    assert classify_size(0.02) == "large"
    assert classify_size(0.05) == "large"
    assert classify_size(0.0501) == "very_large"
    assert size_rank("unknown") == 0
    assert size_rank("small") == 1
    assert size_rank("medium") == 2
    assert size_rank("large") == 3
    assert size_rank("very_large") == 4


def test_metrics_with_frame_dimensions():
    metrics = compute_bbox_metrics(100, 100, 300, 250, 1920, 1080, fallback_ratio=0.99)
    assert metrics.width == 200
    assert metrics.height == 150
    assert metrics.area == 30000
    assert metrics.ratio == pytest.approx(30000 / (1920 * 1080))


def test_metrics_without_frame_dimensions_uses_fallback():
    metrics = compute_bbox_metrics(100, 100, 300, 250, None, None, fallback_ratio=0.123)
    assert metrics.ratio == 0.123


def _flags(**overrides):
    values = {
        "ratio": 0.01,
        "width": 200.0,
        "height": 150.0,
        "x1": 100.0,
        "y1": 100.0,
        "x2": 300.0,
        "y2": 250.0,
        "frame_width": 1920,
        "frame_height": 1080,
        "confidence": 0.9,
        "latitude": -12.0,
        "longitude": -77.0,
        "gps_accuracy_m": 4.0,
        "gps_age_ms": 300,
    }
    values.update(overrides)
    return anomaly_flags(**values)


def test_area_too_large_is_flagged_but_not_discarded():
    flags = _flags(
        ratio=0.858,
        width=1800.0,
        height=990.0,
        x1=0.0,
        y1=0.0,
        x2=1800.0,
        y2=990.0,
    )
    assert "AREA_TOO_LARGE" in flags
    assert has_geometric_anomaly(flags) is True
    assert classify_size(0.858) == "very_large"


def test_area_too_small():
    flags = _flags(ratio=0.000048, width=10.0, height=10.0, x2=110.0, y2=110.0)
    assert "AREA_TOO_SMALL" in flags


def test_aspect_extreme():
    flags = _flags(ratio=0.024, width=1000.0, height=50.0, x2=1500.0, y2=550.0)
    assert "ASPECT_EXTREME" in flags


def test_out_of_bounds_and_touches_border():
    out = _flags(x1=-10.0)
    assert "OUT_OF_BOUNDS" in out

    border = _flags(x1=10.0, y1=500.0, x2=200.0, y2=700.0)
    assert "TOUCHES_BORDER" in border


def test_non_geometric_flags_do_not_set_bbox_anomaly():
    flags = _flags(confidence=0.1, latitude=None, longitude=None)
    assert "LOW_CONFIDENCE" in flags
    assert "NO_GPS" in flags
    assert has_geometric_anomaly(flags) is False
