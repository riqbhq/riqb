"""HTTP service health monitoring.

Every monitored service runs its own asyncio loop with its own interval. Each
check records the status code, the response time and any error, then derives
the service status:

* ``up``        — the last check succeeded within the latency threshold
* ``degraded``  — the last check succeeded but was slow, or it failed and the
                  number of consecutive failures is still below the threshold
* ``down``      — ``failure_threshold`` consecutive checks failed
* ``pending``   — no check has completed yet
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
import time
from collections import deque
from collections.abc import Awaitable, Callable, Iterable
from datetime import UTC, datetime
from pathlib import Path

import httpx
import yaml

from app.models import (
    CheckResult,
    ServiceDefinition,
    ServiceDetail,
    ServiceState,
    ServiceStatus,
)
from app.telemetry import Telemetry

log = logging.getLogger(__name__)

CheckListener = Callable[[ServiceState], Awaitable[None] | None]

_ENV_PATTERN = re.compile(r"\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}")


def _expand_env(value: str) -> str:
    """Expand ``${VAR}`` and ``${VAR:-default}`` placeholders."""

    def repl(match: re.Match[str]) -> str:
        name, default = match.group(1), match.group(2)
        return os.environ.get(name) or (default if default is not None else "")

    return _ENV_PATTERN.sub(repl, value)


def load_service_definitions(path: Path) -> list[ServiceDefinition]:
    """Load the monitored services from a YAML file.

    String values may reference environment variables, which lets the same
    file work for local development and inside Docker Compose.
    """
    if not path.exists():
        log.warning("Services file %s not found; starting with no services", path)
        return []
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    defaults = raw.get("defaults", {}) or {}
    services = []
    for entry in raw.get("services", []) or []:
        merged = {**defaults, **entry}
        merged = {k: _expand_env(v) if isinstance(v, str) else v for k, v in merged.items()}
        services.append(ServiceDefinition.model_validate(merged))
    ids = [s.id for s in services]
    duplicates = {i for i in ids if ids.count(i) > 1}
    if duplicates:
        raise ValueError(f"duplicate service ids in {path}: {sorted(duplicates)}")
    return services


class ServiceMonitor:
    def __init__(
        self,
        definitions: Iterable[ServiceDefinition],
        telemetry: Telemetry,
        history_size: int = 120,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._telemetry = telemetry
        self._history_size = history_size
        self._transport = transport
        self._client: httpx.AsyncClient | None = None
        self._states: dict[str, ServiceState] = {}
        self._history: dict[str, deque[CheckResult]] = {}
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._listeners: list[CheckListener] = []
        self._running = False
        for definition in definitions:
            self._register(definition)

    # ------------------------------------------------------------------ #
    # Lifecycle
    # ------------------------------------------------------------------ #

    def add_listener(self, listener: CheckListener) -> None:
        self._listeners.append(listener)

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                transport=self._transport,
                follow_redirects=True,
                headers={"User-Agent": "CloudPulse-HealthCheck/1.0"},
            )
        return self._client

    async def start(self) -> None:
        self._running = True
        for service_id in self._states:
            self._spawn(service_id)

    async def stop(self) -> None:
        self._running = False
        tasks = list(self._tasks.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self._tasks.clear()
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def _spawn(self, service_id: str) -> None:
        if service_id in self._tasks:
            return
        self._tasks[service_id] = asyncio.create_task(
            self._loop(service_id), name=f"healthcheck:{service_id}"
        )

    async def _loop(self, service_id: str) -> None:
        while self._running and service_id in self._states:
            started = time.monotonic()
            try:
                await self.check(service_id)
            except asyncio.CancelledError:
                raise
            except Exception:  # pragma: no cover - defensive: never kill the loop
                log.exception("Unexpected error while checking %s", service_id)
            state = self._states.get(service_id)
            if state is None:
                return
            elapsed = time.monotonic() - started
            await asyncio.sleep(max(0.5, state.definition.interval_seconds - elapsed))

    # ------------------------------------------------------------------ #
    # Registry
    # ------------------------------------------------------------------ #

    def _register(self, definition: ServiceDefinition) -> None:
        if definition.id in self._states:
            raise ValueError(f"service '{definition.id}' already exists")
        self._states[definition.id] = ServiceState(definition=definition)
        self._history[definition.id] = deque(maxlen=self._history_size)
        self._telemetry.services_monitored.set(len(self._states))

    def add(self, definition: ServiceDefinition) -> ServiceState:
        self._register(definition)
        if self._running:
            self._spawn(definition.id)
        return self._states[definition.id]

    async def remove(self, service_id: str) -> bool:
        state = self._states.pop(service_id, None)
        if state is None:
            return False
        self._history.pop(service_id, None)
        task = self._tasks.pop(service_id, None)
        if task is not None:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        self._telemetry.forget_service(service_id, state.definition.group)
        self._telemetry.services_monitored.set(len(self._states))
        return True

    def list_services(self) -> list[ServiceState]:
        return list(self._states.values())

    def get(self, service_id: str) -> ServiceState | None:
        return self._states.get(service_id)

    def detail(self, service_id: str) -> ServiceDetail | None:
        state = self._states.get(service_id)
        if state is None:
            return None
        return ServiceDetail(**state.model_dump(), history=list(self._history[service_id]))

    def history(self, service_id: str) -> list[CheckResult]:
        return list(self._history.get(service_id, []))

    # ------------------------------------------------------------------ #
    # Checks
    # ------------------------------------------------------------------ #

    async def _probe(self, definition: ServiceDefinition) -> CheckResult:
        client = self._get_client()
        started = time.perf_counter()
        now = datetime.now(UTC)
        try:
            response = await client.request(
                definition.method, str(definition.url), timeout=definition.timeout_seconds
            )
        except httpx.TimeoutException:
            return CheckResult(
                timestamp=now,
                success=False,
                response_time_ms=round((time.perf_counter() - started) * 1000, 2),
                error=f"Timed out after {definition.timeout_seconds:g}s",
            )
        except httpx.HTTPError as exc:
            message = str(exc) or exc.__class__.__name__
            return CheckResult(timestamp=now, success=False, error=f"Connection error: {message}")

        elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
        ok = response.status_code in definition.expected_status
        return CheckResult(
            timestamp=now,
            success=ok,
            status_code=response.status_code,
            response_time_ms=elapsed_ms,
            error=None if ok else f"Unexpected status code {response.status_code}",
        )

    async def check(self, service_id: str) -> CheckResult:
        """Run one health check for ``service_id`` and update its state."""
        state = self._states.get(service_id)
        if state is None:
            raise KeyError(service_id)
        definition = state.definition
        result = await self._probe(definition)

        # The service may have been removed while the request was in flight.
        if self._states.get(service_id) is not state:
            return result

        history = self._history[service_id]
        history.append(result)

        state.last_checked = result.timestamp
        state.last_status_code = result.status_code
        state.last_response_time_ms = result.response_time_ms
        state.total_checks += 1

        if result.success:
            state.consecutive_failures = 0
            state.last_success = result.timestamp
            state.last_error = None
            slow = (result.response_time_ms or 0) > definition.latency_threshold_ms
            state.status = ServiceStatus.DEGRADED if slow else ServiceStatus.UP
            state.consecutive_slow = state.consecutive_slow + 1 if slow else 0
            if slow:
                state.last_error = (
                    f"Slow response: {result.response_time_ms:.0f} ms "
                    f"(threshold {definition.latency_threshold_ms:.0f} ms)"
                )
        else:
            state.consecutive_failures += 1
            state.consecutive_slow = 0
            state.total_failures += 1
            state.last_failure = result.timestamp
            state.last_error = result.error
            if state.consecutive_failures >= definition.failure_threshold:
                state.status = ServiceStatus.DOWN
            else:
                state.status = ServiceStatus.DEGRADED

        successes = [c for c in history if c.success]
        state.uptime_percent = round(100 * len(successes) / len(history), 2)
        timings = [c.response_time_ms for c in successes if c.response_time_ms is not None]
        state.avg_response_time_ms = round(sum(timings) / len(timings), 2) if timings else None

        self._telemetry.record_check(
            service_id, definition.group, state.status, result.success, result.response_time_ms
        )
        for listener in self._listeners:
            outcome = listener(state)
            if asyncio.iscoroutine(outcome):
                await outcome
        return result
