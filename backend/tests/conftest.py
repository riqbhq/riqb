from __future__ import annotations

from collections.abc import Callable, Iterator

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.core import RiqbPlatform
from app.main import create_app
from app.models import ServiceDefinition, Thresholds
from app.monitoring.services import ServiceMonitor
from app.telemetry import Telemetry


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(
        enable_service_monitor=False,
        services_file=tmp_path / "missing.yaml",
        sample_interval_seconds=60,
        alert_sustain_samples=2,
        # Keep real host load from raising system alerts during API tests.
        cpu_warning_threshold=99,
        cpu_critical_threshold=100,
        memory_warning_threshold=99,
        memory_critical_threshold=100,
        disk_warning_threshold=99,
        disk_critical_threshold=100,
    )


@pytest.fixture
def telemetry() -> Telemetry:
    return Telemetry()


@pytest.fixture
def thresholds() -> Thresholds:
    return Thresholds(
        cpu_warning=70,
        cpu_critical=90,
        memory_warning=80,
        memory_critical=95,
        disk_warning=85,
        disk_critical=95,
        sustain_samples=2,
    )


def make_service(**overrides) -> ServiceDefinition:
    data = {
        "id": "svc-a",
        "name": "Service A",
        "url": "http://svc-a.test/health",
        "interval_seconds": 10,
        "timeout_seconds": 1,
        "latency_threshold_ms": 500,
        "failure_threshold": 2,
    }
    data.update(overrides)
    return ServiceDefinition(**data)


class FakeBackend:
    """Programmable httpx transport: each call pops the next behaviour."""

    def __init__(self) -> None:
        self.responses: list[Callable[[httpx.Request], httpx.Response]] = []
        self.default: Callable[[httpx.Request], httpx.Response] = lambda r: httpx.Response(200)
        self.calls = 0

    def queue(self, *handlers: Callable[[httpx.Request], httpx.Response]) -> None:
        self.responses.extend(handlers)

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.calls += 1
        handler = self.responses.pop(0) if self.responses else self.default
        return handler(request)

    @property
    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self)


def ok(_: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json={"status": "ok"})


def error_500(_: httpx.Request) -> httpx.Response:
    return httpx.Response(500)


def refuse(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("connection refused", request=request)


def timeout(request: httpx.Request) -> httpx.Response:
    raise httpx.ReadTimeout("timed out", request=request)


@pytest.fixture
def fake_backend() -> FakeBackend:
    return FakeBackend()


@pytest.fixture
def platform(settings, fake_backend) -> RiqbPlatform:
    cp = RiqbPlatform(settings, services=[])
    cp.services = ServiceMonitor(
        [make_service()], cp.telemetry, history_size=50, transport=fake_backend.transport
    )
    cp.services.add_listener(cp.alerts.evaluate_service)
    return cp


@pytest.fixture
def client(settings, platform) -> Iterator[TestClient]:
    app = create_app(settings, platform)
    # Host must be one of Settings.allowed_hosts; "testserver" is not.
    with TestClient(app, base_url="http://localhost:8000") as test_client:
        yield test_client
