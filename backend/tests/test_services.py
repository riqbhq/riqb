"""Service health monitoring tests."""

from __future__ import annotations

import asyncio
import textwrap

import httpx
import pytest
from pydantic import ValidationError

from app.api.demo import search_in_outage
from app.models import ServiceStatus
from app.monitoring.services import ServiceMonitor, load_service_definitions
from tests.conftest import error_500, make_service, ok, refuse, timeout


def make_monitor(fake_backend, telemetry, **overrides) -> ServiceMonitor:
    return ServiceMonitor(
        [make_service(**overrides)], telemetry, history_size=10, transport=fake_backend.transport
    )


async def test_successful_check_marks_service_up(fake_backend, telemetry):
    monitor = make_monitor(fake_backend, telemetry)
    fake_backend.queue(ok)
    result = await monitor.check("svc-a")
    state = monitor.get("svc-a")
    assert result.success and result.status_code == 200
    assert result.response_time_ms is not None and result.response_time_ms >= 0
    assert state.status == ServiceStatus.UP
    assert state.last_success == result.timestamp
    assert state.uptime_percent == 100.0
    await monitor.stop()


async def test_failure_threshold_before_down(fake_backend, telemetry):
    monitor = make_monitor(fake_backend, telemetry, failure_threshold=3)
    fake_backend.queue(ok, error_500, error_500, error_500)
    await monitor.check("svc-a")
    await monitor.check("svc-a")
    assert monitor.get("svc-a").status == ServiceStatus.DEGRADED
    await monitor.check("svc-a")
    assert monitor.get("svc-a").status == ServiceStatus.DEGRADED
    await monitor.check("svc-a")
    state = monitor.get("svc-a")
    assert state.status == ServiceStatus.DOWN
    assert state.consecutive_failures == 3
    assert state.last_error == "Unexpected status code 500"
    assert state.uptime_percent == 25.0
    await monitor.stop()


async def test_recovery_resets_failures(fake_backend, telemetry):
    monitor = make_monitor(fake_backend, telemetry, failure_threshold=1)
    fake_backend.queue(refuse, ok)
    await monitor.check("svc-a")
    assert monitor.get("svc-a").status == ServiceStatus.DOWN
    await monitor.check("svc-a")
    state = monitor.get("svc-a")
    assert state.status == ServiceStatus.UP
    assert state.consecutive_failures == 0
    assert state.last_error is None
    await monitor.stop()


async def test_connection_error_and_timeout_are_failures(fake_backend, telemetry):
    monitor = make_monitor(fake_backend, telemetry)
    fake_backend.queue(refuse, timeout)
    first = await monitor.check("svc-a")
    second = await monitor.check("svc-a")
    assert not first.success and first.error.startswith("Connection error")
    assert not second.success and second.error.startswith("Timed out")
    assert monitor.get("svc-a").status == ServiceStatus.DOWN
    await monitor.stop()


async def test_slow_response_is_degraded(telemetry):
    async def slow_handler(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(0.05)
        return httpx.Response(200)

    monitor = ServiceMonitor(
        [make_service(latency_threshold_ms=10)],
        telemetry,
        transport=httpx.MockTransport(slow_handler),
    )
    await monitor.check("svc-a")
    state = monitor.get("svc-a")
    assert state.status == ServiceStatus.DEGRADED
    assert state.consecutive_slow == 1
    assert "Slow response" in state.last_error
    await monitor.stop()


async def test_expected_status_codes_are_configurable(fake_backend, telemetry):
    monitor = make_monitor(fake_backend, telemetry, expected_status=[204])
    fake_backend.queue(ok, lambda r: httpx.Response(204))
    assert not (await monitor.check("svc-a")).success
    assert (await monitor.check("svc-a")).success
    await monitor.stop()


async def test_history_is_bounded(fake_backend, telemetry):
    monitor = make_monitor(fake_backend, telemetry)
    for _ in range(15):
        await monitor.check("svc-a")
    assert len(monitor.history("svc-a")) == 10
    assert monitor.get("svc-a").total_checks == 15
    await monitor.stop()


async def test_scheduler_runs_checks_on_interval(fake_backend, telemetry):
    monitor = ServiceMonitor(
        [make_service(interval_seconds=2, timeout_seconds=1)],
        telemetry,
        transport=fake_backend.transport,
    )
    await monitor.start()
    await asyncio.sleep(0.2)
    await monitor.stop()
    assert fake_backend.calls == 1
    assert monitor.get("svc-a").status == ServiceStatus.UP


async def test_add_and_remove_service(fake_backend, telemetry):
    monitor = make_monitor(fake_backend, telemetry)
    monitor.add(make_service(id="svc-b", name="Service B"))
    assert {s.definition.id for s in monitor.list_services()} == {"svc-a", "svc-b"}
    with pytest.raises(ValueError):
        monitor.add(make_service(id="svc-b", name="Duplicate"))
    assert await monitor.remove("svc-b") is True
    assert await monitor.remove("svc-b") is False
    await monitor.stop()


def test_service_definition_validation():
    with pytest.raises(ValidationError):
        make_service(timeout_seconds=20, interval_seconds=10)
    with pytest.raises(ValidationError):
        make_service(expected_status=[700])
    with pytest.raises(ValidationError):
        make_service(id="Invalid ID")


def test_load_service_definitions_expands_env(tmp_path, monkeypatch):
    monkeypatch.setenv("TARGET_HOST", "http://api.internal:9000")
    path = tmp_path / "services.yaml"
    path.write_text(
        textwrap.dedent(
            """
            defaults:
              interval_seconds: 30
              timeout_seconds: 3
            services:
              - id: api
                name: API
                url: ${TARGET_HOST}/health
              - id: web
                name: Web
                url: ${UNSET_VARIABLE:-http://web.internal}/health
                interval_seconds: 5
            """
        ),
        encoding="utf-8",
    )
    services = load_service_definitions(path)
    assert str(services[0].url) == "http://api.internal:9000/health"
    assert services[0].interval_seconds == 30
    assert str(services[1].url) == "http://web.internal/health"
    assert services[1].interval_seconds == 5


def test_load_service_definitions_rejects_duplicates(tmp_path):
    path = tmp_path / "services.yaml"
    path.write_text(
        "services:\n"
        "  - {id: dup, name: A, url: 'http://a.test'}\n"
        "  - {id: dup, name: B, url: 'http://b.test'}\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="duplicate"):
        load_service_definitions(path)


def test_bundled_services_file_is_valid():
    from app.config import BASE_DIR

    services = load_service_definitions(BASE_DIR / "config" / "services.yaml")
    assert len(services) >= 4
    assert any(s.demo for s in services)


def test_demo_search_outage_schedule():
    assert search_in_outage(0) is True
    assert search_in_outage(59) is True
    assert search_in_outage(60) is False
    assert search_in_outage(359) is False
    assert search_in_outage(360) is True


# --------------------------------------------------------------------------- #
# Services API
# --------------------------------------------------------------------------- #


def test_services_api_lifecycle(client, fake_backend):
    listing = client.get("/api/services").json()
    assert [s["definition"]["id"] for s in listing] == ["svc-a"]
    assert listing[0]["status"] == "pending"

    fake_backend.queue(ok)
    result = client.post("/api/services/svc-a/check").json()
    assert result["success"] is True

    listing = client.get("/api/services", params={"history_limit": 5}).json()
    assert len(listing[0]["history"]) == 1
    assert client.get("/api/services").json()[0]["history"] == []

    detail = client.get("/api/services/svc-a").json()
    assert detail["status"] == "up"
    assert len(detail["history"]) == 1
    assert len(client.get("/api/services/svc-a/history").json()) == 1

    new_service = {
        "id": "svc-new",
        "name": "New Service",
        "url": "http://new.test/health",
        "interval_seconds": 30,
        "timeout_seconds": 5,
    }
    assert client.post("/api/services", json=new_service).status_code == 201
    assert client.post("/api/services", json=new_service).status_code == 409
    assert client.delete("/api/services/svc-new").status_code == 204
    assert client.get("/api/services/svc-new").status_code == 404


def test_services_api_validation_and_404(client):
    assert client.get("/api/services/nope").status_code == 404
    assert client.post("/api/services/nope/check").status_code == 404
    bad = {"id": "x y", "name": "Bad", "url": "not-a-url"}
    assert client.post("/api/services", json=bad).status_code == 422


def test_service_metrics_exported(client, fake_backend):
    fake_backend.queue(error_500, error_500)
    client.post("/api/services/svc-a/check")
    client.post("/api/services/svc-a/check")
    text = client.get("/metrics").text
    assert 'cloudpulse_service_up{group="default",service="svc-a"} 0.0' in text
    assert 'cloudpulse_service_checks_total{result="failure",service="svc-a"} 2.0' in text
