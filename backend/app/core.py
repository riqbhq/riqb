"""The RIQB runtime: wires collectors, monitors and the alert engine."""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import UTC, datetime

from app import __version__
from app.collectors.system import SystemCollector
from app.config import Settings
from app.models import (
    HealthState,
    Integrations,
    Overview,
    RuntimeSettings,
    ServiceCounts,
    ServiceDefinition,
    ServiceStatus,
    SystemSnapshot,
    Thresholds,
)
from app.monitoring.alerts import AlertEngine
from app.monitoring.services import ServiceMonitor, load_service_definitions
from app.telemetry import Telemetry

log = logging.getLogger(__name__)


def _count(n: int, noun: str) -> str:
    return f"{n} {noun}{'' if n == 1 else 's'}"


def thresholds_from_settings(settings: Settings) -> Thresholds:
    return Thresholds(
        cpu_warning=settings.cpu_warning_threshold,
        cpu_critical=settings.cpu_critical_threshold,
        memory_warning=settings.memory_warning_threshold,
        memory_critical=settings.memory_critical_threshold,
        disk_warning=settings.disk_warning_threshold,
        disk_critical=settings.disk_critical_threshold,
        sustain_samples=settings.alert_sustain_samples,
    )


class RiqbPlatform:
    def __init__(
        self,
        settings: Settings,
        services: list[ServiceDefinition] | None = None,
        service_monitor: ServiceMonitor | None = None,
    ) -> None:
        self.settings = settings
        self.started_monotonic = time.monotonic()
        self.telemetry = Telemetry()
        self.collector = SystemCollector(settings.disk_path, settings.history_size)
        self.alerts = AlertEngine(
            thresholds_from_settings(settings), self.telemetry, settings.alert_history_size
        )
        if service_monitor is None:
            definitions = (
                services
                if services is not None
                else load_service_definitions(settings.services_file)
            )
            service_monitor = ServiceMonitor(
                definitions, self.telemetry, settings.service_history_size
            )
        self.services = service_monitor
        self.services.add_listener(self.alerts.evaluate_service)
        self._sampler: asyncio.Task[None] | None = None

    # ------------------------------------------------------------------ #

    @property
    def uptime_seconds(self) -> float:
        return time.monotonic() - self.started_monotonic

    def _process(self, snapshot: SystemSnapshot) -> None:
        self.telemetry.record_snapshot(snapshot, self.collector.uptime_seconds())
        self.alerts.evaluate_system(snapshot)

    def collect(self) -> None:
        """Take one system sample, export it and evaluate system alerts."""
        self._process(self.collector.sample())

    async def _sample_loop(self) -> None:
        interval = self.settings.sample_interval_seconds
        while True:
            # start() already took the first sample, so wait one interval first.
            await asyncio.sleep(interval)
            try:
                # psutil calls can block briefly, so sample in a worker thread and
                # update shared state back on the event loop.
                self._process(await asyncio.to_thread(self.collector.sample))
            except Exception:  # pragma: no cover - keep sampling no matter what
                log.exception("System metric collection failed")

    async def start(self, *, run_service_monitor: bool = True) -> None:
        self.collect()
        self._sampler = asyncio.create_task(self._sample_loop(), name="system-sampler")
        if run_service_monitor:
            await self.services.start()

    async def stop(self) -> None:
        if self._sampler is not None:
            self._sampler.cancel()
            await asyncio.gather(self._sampler, return_exceptions=True)
            self._sampler = None
        await self.services.stop()

    # ------------------------------------------------------------------ #

    def service_counts(self) -> ServiceCounts:
        states = self.services.list_services()
        return ServiceCounts(
            total=len(states),
            up=sum(s.status == ServiceStatus.UP for s in states),
            degraded=sum(s.status == ServiceStatus.DEGRADED for s in states),
            down=sum(s.status == ServiceStatus.DOWN for s in states),
            pending=sum(s.status == ServiceStatus.PENDING for s in states),
        )

    def overview(self) -> Overview:
        snap = self.collector.latest()
        counts = self.service_counts()
        alerts = self.alerts.summary()

        reasons: list[str] = []
        health = HealthState.HEALTHY
        if counts.down:
            reasons.append(_count(counts.down, "service") + " down")
        if alerts.critical:
            reasons.append(_count(alerts.critical, "critical alert") + " active")
        if reasons:
            health = HealthState.CRITICAL
        if counts.degraded:
            reasons.append(_count(counts.degraded, "service") + " degraded")
        if alerts.warning:
            reasons.append(_count(alerts.warning, "warning alert") + " active")
        if reasons and health == HealthState.HEALTHY:
            health = HealthState.DEGRADED
        if counts.pending:
            reasons.append(_count(counts.pending, "service") + " awaiting first check")
            if health == HealthState.HEALTHY:
                health = HealthState.PENDING
        if not reasons:
            reasons.append("All systems operational")

        return Overview(
            timestamp=snap.timestamp,
            health=health,
            health_reasons=reasons,
            cpu_percent=snap.cpu_percent,
            memory_percent=snap.memory_percent,
            disk_percent=snap.disk_percent,
            uptime_seconds=round(self.collector.uptime_seconds(), 1),
            services=counts,
            alerts=alerts,
        )

    def runtime_settings(self) -> RuntimeSettings:
        s = self.settings
        return RuntimeSettings(
            environment=s.environment,
            version=__version__,
            sample_interval_seconds=s.sample_interval_seconds,
            history_size=s.history_size,
            thresholds=self.alerts.thresholds,
            integrations=Integrations(
                grafana_url=s.grafana_url,
                prometheus_url=s.prometheus_url,
                alertmanager_url=s.alertmanager_url,
            ),
        )

    @staticmethod
    def now() -> datetime:
        return datetime.now(UTC)
