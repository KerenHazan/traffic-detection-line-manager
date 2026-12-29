import json
import time

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture
def client(tmp_path):
    return TestClient(
        create_app(tmp_path / "lines.sqlite3", api_delay_seconds=0),
        base_url="http://127.0.0.1",
        client=("127.0.0.1", 50000),
    )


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
    client = TestClient(
        create_app(database, api_delay_seconds=0),
        base_url="http://127.0.0.1",
        client=("127.0.0.1", 50000),
    )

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

    restarted_client = TestClient(
        create_app(database, api_delay_seconds=0),
        base_url="http://127.0.0.1",
        client=("127.0.0.1", 50000),
    )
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
    client = TestClient(
        create_app(tmp_path / "lines.sqlite3"),
        base_url="http://127.0.0.1",
        client=("127.0.0.1", 50000),
    )

    started = time.monotonic()
    response = client.get("/api/lines")
    elapsed = time.monotonic() - started

    assert response.status_code == 200
    assert elapsed >= 5


def test_local_app_sets_security_headers(tmp_path):
    client = TestClient(
        create_app(tmp_path / "lines.sqlite3", api_delay_seconds=0),
        base_url="http://127.0.0.1",
        client=("127.0.0.1", 50000),
    )

    response = client.get("/")

    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert "default-src 'self'" in response.headers["content-security-policy"]
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"


def test_rejects_requests_from_non_loopback_clients(tmp_path):
    client = TestClient(
        create_app(tmp_path / "lines.sqlite3", api_delay_seconds=0),
        base_url="http://127.0.0.1",
        client=("203.0.113.10", 50000),
    )

    response = client.get("/")

    assert response.status_code == 403
    assert response.json()["detail"] == "Local access only"


def test_rejects_unknown_host(tmp_path):
    client = TestClient(
        create_app(tmp_path / "lines.sqlite3", api_delay_seconds=0),
        base_url="http://attacker.example",
        client=("127.0.0.1", 50000),
    )

    assert client.get("/").status_code == 400


def test_rejects_oversized_request_bodies(tmp_path):
    client = TestClient(
        create_app(tmp_path / "lines.sqlite3", api_delay_seconds=0),
        base_url="http://127.0.0.1",
        client=("127.0.0.1", 50000),
    )

    response = client.post(
        "/api/lines",
        content="x" * (64 * 1024 + 1),
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 413
