import json
import time

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture
def client(tmp_path):
    return TestClient(create_app(tmp_path / "lines.sqlite3", api_delay_seconds=0))


def valid_line(**overrides):
    line = {
        "name": "Northbound",
        "direction": "forward",
        "start": {"x": 0.2, "y": 0.3},
        "end": {"x": 0.8, "y": 0.7},
    }
    return {**line, **overrides}


def test_lines_crud_and_persist_after_app_recreation(tmp_path):
    database = tmp_path / "lines.sqlite3"
    client = TestClient(create_app(database, api_delay_seconds=0))

    created = client.post("/api/lines", json=valid_line())
    assert created.status_code == 201
    line_id = created.json()["id"]

    updated = client.put(
        f"/api/lines/{line_id}",
        json=valid_line(name="Updated", direction="both"),
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Updated"
    assert updated.json()["direction"] == "both"

    restarted_client = TestClient(create_app(database, api_delay_seconds=0))
    assert restarted_client.get("/api/lines").json()[0]["id"] == line_id
    assert restarted_client.delete(f"/api/lines/{line_id}").status_code == 204
    assert restarted_client.get("/api/lines").json() == []


@pytest.mark.parametrize(
    "payload",
    [
        valid_line(name="   "),
        valid_line(direction="sideways"),
        valid_line(start={"x": -0.1, "y": 0.5}),
        valid_line(end={"x": 0.2, "y": 0.3}),
    ],
)
def test_rejects_invalid_line_input(client, payload):
    assert client.post("/api/lines", json=payload).status_code == 422


def test_rejects_non_finite_coordinates(client):
    payload = valid_line(start={"x": float("nan"), "y": 0.5})
    response = client.post(
        "/api/lines",
        content=json.dumps(payload, allow_nan=True),
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422


def test_update_and_delete_missing_line_return_404(client):
    assert client.put("/api/lines/404", json=valid_line()).status_code == 404
    assert client.delete("/api/lines/404").status_code == 404


def test_api_requests_wait_five_seconds_by_default(tmp_path, monkeypatch):
    monkeypatch.delenv("TRAFFIC_API_DELAY_SECONDS", raising=False)
    client = TestClient(create_app(tmp_path / "lines.sqlite3"))

    started = time.monotonic()
    response = client.get("/api/lines")
    elapsed = time.monotonic() - started

    assert response.status_code == 200
    assert elapsed >= 5
