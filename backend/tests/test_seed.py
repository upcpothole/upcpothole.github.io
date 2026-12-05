from __future__ import annotations

from app.seed_demo import seed


def test_seed_inserts_15_demo_events(client):
    assert seed(reset=True) == 0

    listing = client.get("/api/v1/events", params={"limit": 2000})
    assert listing.status_code == 200
    events = listing.json()
    assert len(events) == 14  # 15 menos el falso positivo

    stats = client.get("/api/v1/stats").json()
    assert stats["total"] == 15
    assert stats["with_gps"] == 15
    assert stats["by_status"]["confirmed"] == 8
    assert stats["by_status"]["unreviewed"] == 4
    assert stats["by_status"]["repaired"] == 2
    assert stats["by_status"]["false_positive"] == 1

    sizes = {event["size_class"] for event in events}
    assert sizes == {"small", "medium", "large", "very_large"}
    missed = [event for event in events if event["has_missed_pothole"]]
    assert [event["event_uuid"] for event in missed] == ["demo-0015"]


def test_seed_is_idempotent(client):
    seed(reset=True)
    assert seed() == 0
    stats = client.get("/api/v1/stats").json()
    assert stats["total"] == 15
