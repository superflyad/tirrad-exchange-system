"""Public hosting gates keep anonymous simulation bounded."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from sim.api.app import create_app
from sim.api.models import SessionRunRequest
from sim.api.public_mode import PublicRequestGate, PublicRunGate
from sim.api.storage.in_memory import InMemoryRunStore


def test_public_mode_allows_bounded_demo_and_blocks_admin_writes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TES_PUBLIC_MODE", "1")
    client = TestClient(create_app(InMemoryRunStore()))

    assert client.get("/health").status_code == 200
    assert client.get("/docs").status_code == 404
    response = client.post("/sessions/run", json={"scenario": "calm_market", "steps": 5, "participants": 6})
    assert response.status_code == 200
    run_id = response.json()["run_id"]
    assert client.get(f"/runs/{run_id}").status_code == 200
    assert client.post("/backtests/run", json={"strategy": "crossing_taker"}).status_code == 403
    assert client.delete(f"/runs/{run_id}").status_code == 403
    assert client.post("/scheduler/requeue-stale").status_code == 403
    assert client.post("/runs/diff", json={}).status_code != 403


@pytest.mark.parametrize(
    "payload",
    [
        {"steps": 41},
        {"participants": 17},
        {"symbols": ["DEFAULT", "ALT"]},
        {"scenario": "volatile_market"},
        {"mode": "queued"},
        {"depth_levels": 9},
        {"stream_events": True},
    ],
)
def test_public_mode_rejects_unbounded_sessions(
    monkeypatch: pytest.MonkeyPatch, payload: dict[str, object]
) -> None:
    monkeypatch.setenv("TES_PUBLIC_MODE", "1")
    client = TestClient(create_app(InMemoryRunStore()))
    assert client.post("/sessions/run", json=payload).status_code == 422


def test_public_mode_rejects_oversized_body(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TES_PUBLIC_MODE", "1")
    client = TestClient(create_app(InMemoryRunStore()))
    response = client.post("/sessions/run", content=b"x" * 8_001)
    assert response.status_code == 413


def test_public_run_survives_api_restart(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("TES_PUBLIC_MODE", "1")
    database = str(tmp_path / "runs.sqlite")
    first = TestClient(create_app(store_kind="sqlite", sqlite_path=database))
    response = first.post("/sessions/run", json={"scenario": "calm_market", "steps": 5, "participants": 6})
    assert response.status_code == 200
    run_id = response.json()["run_id"]

    restarted = TestClient(create_app(store_kind="sqlite", sqlite_path=database))
    assert restarted.get(f"/runs/{run_id}").status_code == 200


def test_public_request_budget_resets_after_window() -> None:
    budget = PublicRequestGate()
    assert all(budget.allow(10.0) for _ in range(120))
    assert not budget.allow(10.0)
    assert budget.allow(71.0)


def test_public_run_gate_serializes_runs_and_caps_history() -> None:
    store = InMemoryRunStore()
    gate = PublicRunGate()
    payload = SessionRunRequest(participants=6)
    with gate.claim(payload, store):
        with pytest.raises(HTTPException) as exc:
            with gate.claim(payload, store):
                pass
        assert exc.value.status_code == 429

    for _ in range(200):
        store.create_run(run_type="session", config={})
    with pytest.raises(HTTPException) as exc:
        with gate.claim(payload, store):
            pass
    assert exc.value.status_code == 503
