"""Guards for an API without user accounts, and service lifecycle under a live scheduler."""

from __future__ import annotations

import time

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.security import CROSS_ORIGIN_DETAIL, HOST_DETAIL, hostname

CHECK = "/api/services/svc-a/check"


# --------------------------------------------------------------------------- #
# Cross-site writes
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize("origin", ["https://evil.example", "null", "http://localhost:8080"])
def test_writes_from_other_origins_are_rejected(client, fake_backend, origin):
    response = client.post(CHECK, headers={"Origin": origin})
    assert response.status_code == 403
    assert response.json() == {"detail": CROSS_ORIGIN_DETAIL}
    assert fake_backend.calls == 0


def test_every_write_method_is_guarded(client):
    evil = {"Origin": "https://evil.example"}
    assert client.delete("/api/services/svc-a", headers=evil).status_code == 403
    assert client.get("/api/services/svc-a").status_code == 200

    thresholds = client.get("/api/settings/thresholds").json()
    assert client.put("/api/settings/thresholds", json=thresholds, headers=evil).status_code == 403

    service = {"id": "svc-x", "name": "X", "url": "http://x.test/"}
    assert client.post("/api/services", json=service, headers=evil).status_code == 403
    assert client.get("/api/services/svc-x").status_code == 404


@pytest.mark.parametrize(
    "headers",
    [
        {},  # curl, scripts, Prometheus and Alertmanager send no Origin
        {"Origin": "http://localhost:8000"},  # same origin as the Host header
        {"Origin": "http://LOCALHOST:8000/"},
        {"Origin": "http://localhost:5173"},  # listed in RIQB_CORS_ORIGINS
    ],
)
def test_writes_from_the_dashboard_and_tools_pass(client, fake_backend, headers):
    assert client.post(CHECK, headers=headers).status_code == 200
    assert fake_backend.calls == 1


def test_reads_are_not_affected_by_origin(client):
    response = client.get("/api/overview", headers={"Origin": "https://evil.example"})
    assert response.status_code == 200


# --------------------------------------------------------------------------- #
# Host allow-list (DNS rebinding)
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize("host", ["localhost:8000", "127.0.0.1", "[::1]:8000", "LocalHost"])
def test_loopback_hosts_are_always_served(client, host):
    assert client.get("/api/health", headers={"Host": host}).status_code == 200


@pytest.mark.parametrize(
    "host", ["evil.example", "localhost.evil.example", "10.0.0.5:8000", "backend:8000", ""]
)
def test_unknown_hosts_are_rejected(client, host):
    response = client.get("/api/health", headers={"Host": host})
    assert response.status_code == 400
    assert response.json() == {"detail": HOST_DETAIL}


def test_metrics_endpoint_is_guarded_too(client):
    assert client.get("/metrics", headers={"Host": "evil.example"}).status_code == 400


def _app_with_hosts(settings: Settings, platform, hosts: str) -> TestClient:
    settings.allowed_hosts = hosts
    return TestClient(create_app(settings, platform), base_url="http://riqb.example.com")


def test_extra_hosts_are_configurable(settings, platform):
    with _app_with_hosts(settings, platform, "riqb.example.com, 192.168.1.20, backend") as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/health", headers={"Host": "192.168.1.20:8080"}).status_code == 200
        assert client.get("/metrics", headers={"Host": "backend:8000"}).status_code == 200
        assert client.get("/api/health", headers={"Host": "localhost"}).status_code == 200
        assert client.get("/api/health", headers={"Host": "evil.example"}).status_code == 400


def test_wildcards(settings, platform):
    with _app_with_hosts(settings, platform, "*.example.com") as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/health", headers={"Host": "example.com"}).status_code == 400
    with _app_with_hosts(settings, platform, "*") as client:
        assert client.get("/api/health", headers={"Host": "anything.test"}).status_code == 200


def test_allowed_hosts_from_environment(monkeypatch):
    loopback = ["localhost", "127.0.0.1", "[::1]"]
    monkeypatch.setenv("RIQB_ALLOWED_HOSTS", " monitor.lan , 10.0.0.5 ,localhost,")
    assert Settings().allowed_host_list == [*loopback, "monitor.lan", "10.0.0.5"]
    monkeypatch.setenv("RIQB_ALLOWED_HOSTS", "")
    assert Settings().allowed_host_list == loopback


@pytest.mark.parametrize(
    ("header", "expected"),
    [
        ("localhost:8000", "localhost"),
        ("Example.COM", "example.com"),
        ("[::1]:8000", "[::1]"),
        ("[::1]", "[::1]"),
        ("", ""),
    ],
)
def test_hostname_strips_the_port(header, expected):
    assert hostname(header) == expected


# --------------------------------------------------------------------------- #
# Service definitions
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize(
    "url",
    ["https://user:secret@api.test/health", "https://token@api.test/", "https://:secret@api.test/"],
)
def test_service_urls_cannot_carry_credentials(client, url):
    service = {"id": "svc-auth", "name": "Auth", "url": url}
    response = client.post("/api/services", json=service)
    assert response.status_code == 422
    assert "Service URLs cannot contain credentials" in response.json()["detail"][0]["msg"]
    assert client.get("/api/services/svc-auth").status_code == 404


def test_service_added_while_scheduler_runs_is_checked(settings, platform, fake_backend):
    """Regression: the sync handler failed with a 500 once the scheduler was running."""
    settings.enable_service_monitor = True
    app = create_app(settings, platform)
    with TestClient(app, base_url="http://localhost:8000") as client:
        service = {"id": "svc-new", "name": "New", "url": "http://new.test/health"}
        assert client.post("/api/services", json=service).status_code == 201

        deadline = time.monotonic() + 5
        state = client.get("/api/services/svc-new").json()
        while state["total_checks"] == 0 and time.monotonic() < deadline:
            time.sleep(0.05)
            state = client.get("/api/services/svc-new").json()
        assert state["status"] == "up"
        assert state["total_checks"] >= 1

        assert client.delete("/api/services/svc-new").status_code == 204


# --------------------------------------------------------------------------- #
# Overall health while services wait for their first check
# --------------------------------------------------------------------------- #


def test_overview_is_pending_until_services_are_checked(client):
    overview = client.get("/api/overview").json()
    assert overview["health"] == "pending"
    assert overview["health_reasons"] == ["1 service awaiting first check"]

    assert client.post(CHECK).status_code == 200
    overview = client.get("/api/overview").json()
    assert overview["health"] == "healthy"
    assert overview["health_reasons"] == ["All systems operational"]
