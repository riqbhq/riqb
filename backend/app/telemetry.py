"""Prometheus instrumentation.

Each application instance owns its own :class:`CollectorRegistry`, so tests can
create many apps without metric name collisions. All metric names use the
``cloudpulse_`` prefix and follow Prometheus naming conventions.
"""

from __future__ import annotations

import contextlib

from prometheus_client import (
    GC_COLLECTOR,
    PLATFORM_COLLECTOR,
    CollectorRegistry,
    Counter,
    Gauge,
    Histogram,
    Info,
)

from app import __version__
from app.models import AlertSeverity, ServiceStatus, SystemSnapshot

_STATUS_VALUES = {
    ServiceStatus.UP: 1,
    ServiceStatus.DEGRADED: 1,
    ServiceStatus.DOWN: 0,
}


class Telemetry:
    def __init__(self) -> None:
        self.registry = CollectorRegistry(auto_describe=True)
        self.registry.register(PLATFORM_COLLECTOR)
        self.registry.register(GC_COLLECTOR)
        r = self.registry

        self.build_info = Info("cloudpulse_build", "CloudPulse build information", registry=r)
        self.build_info.info({"version": __version__})

        # System ---------------------------------------------------------------
        self.cpu_percent = Gauge(
            "cloudpulse_cpu_usage_percent", "Host CPU utilisation (0-100)", registry=r
        )
        self.cpu_core_percent = Gauge(
            "cloudpulse_cpu_core_usage_percent",
            "Per-core CPU utilisation (0-100)",
            ["core"],
            registry=r,
        )
        self.memory_percent = Gauge(
            "cloudpulse_memory_usage_percent", "Host memory utilisation (0-100)", registry=r
        )
        self.memory_used = Gauge(
            "cloudpulse_memory_used_bytes", "Host memory in use, in bytes", registry=r
        )
        self.memory_total = Gauge(
            "cloudpulse_memory_total_bytes", "Total host memory, in bytes", registry=r
        )
        self.swap_percent = Gauge(
            "cloudpulse_swap_usage_percent", "Swap utilisation (0-100)", registry=r
        )
        self.disk_percent = Gauge(
            "cloudpulse_disk_usage_percent",
            "Disk utilisation of the monitored path (0-100)",
            registry=r,
        )
        self.disk_used = Gauge(
            "cloudpulse_disk_used_bytes", "Disk space used on the monitored path", registry=r
        )
        self.disk_total = Gauge(
            "cloudpulse_disk_total_bytes", "Disk capacity of the monitored path", registry=r
        )
        self.network_sent = Gauge(
            "cloudpulse_network_transmit_bytes_per_second",
            "Network transmit throughput across all interfaces",
            registry=r,
        )
        self.network_recv = Gauge(
            "cloudpulse_network_receive_bytes_per_second",
            "Network receive throughput across all interfaces",
            registry=r,
        )
        self.load_average = Gauge(
            "cloudpulse_load_average", "System load average", ["period"], registry=r
        )
        self.process_count = Gauge(
            "cloudpulse_process_count", "Number of running processes", registry=r
        )
        self.uptime = Gauge(
            "cloudpulse_system_uptime_seconds", "Seconds since host boot", registry=r
        )
        self.samples_total = Counter(
            "cloudpulse_metric_samples", "Number of system metric samples collected", registry=r
        )

        # Services -------------------------------------------------------------
        self.service_up = Gauge(
            "cloudpulse_service_up",
            "1 if the service answered its last health checks, 0 if it is down",
            ["service", "group"],
            registry=r,
        )
        self.service_degraded = Gauge(
            "cloudpulse_service_degraded",
            "1 if the service is responding slower than its latency threshold",
            ["service", "group"],
            registry=r,
        )
        self.service_response_time = Gauge(
            "cloudpulse_service_response_time_seconds",
            "Response time of the most recent health check",
            ["service", "group"],
            registry=r,
        )
        self.service_check_duration = Histogram(
            "cloudpulse_service_check_duration_seconds",
            "Distribution of health check durations",
            ["service"],
            buckets=(0.025, 0.05, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 10),
            registry=r,
        )
        self.service_checks = Counter(
            "cloudpulse_service_checks",
            "Health checks executed, by result",
            ["service", "result"],
            registry=r,
        )
        self.services_monitored = Gauge(
            "cloudpulse_services_monitored", "Number of monitored services", registry=r
        )

        # Alerts ---------------------------------------------------------------
        self.active_alerts = Gauge(
            "cloudpulse_active_alerts", "Active alerts by severity", ["severity"], registry=r
        )
        self.alerts_fired = Counter(
            "cloudpulse_alerts_fired", "Alerts raised since start", ["rule", "severity"], registry=r
        )
        for severity in AlertSeverity:
            self.active_alerts.labels(severity=severity.value).set(0)

    # ------------------------------------------------------------------ #

    def record_snapshot(self, snap: SystemSnapshot, uptime_seconds: float) -> None:
        self.cpu_percent.set(snap.cpu_percent)
        for idx, value in enumerate(snap.cpu_per_core):
            self.cpu_core_percent.labels(core=str(idx)).set(value)
        self.memory_percent.set(snap.memory_percent)
        self.memory_used.set(snap.memory_used_bytes)
        self.memory_total.set(snap.memory_total_bytes)
        if snap.swap_percent is not None:
            self.swap_percent.set(snap.swap_percent)
        self.disk_percent.set(snap.disk_percent)
        self.disk_used.set(snap.disk_used_bytes)
        self.disk_total.set(snap.disk_total_bytes)
        self.network_sent.set(snap.network_sent_bytes_per_sec)
        self.network_recv.set(snap.network_recv_bytes_per_sec)
        for period, value in zip(("1m", "5m", "15m"), snap.load_average or [], strict=False):
            self.load_average.labels(period=period).set(value)
        self.process_count.set(snap.process_count)
        self.uptime.set(uptime_seconds)
        self.samples_total.inc()

    def record_check(
        self,
        service: str,
        group: str,
        status: ServiceStatus,
        success: bool,
        response_time_ms: float | None,
    ) -> None:
        self.service_checks.labels(
            service=service, result="success" if success else "failure"
        ).inc()
        if response_time_ms is not None:
            seconds = response_time_ms / 1000
            self.service_response_time.labels(service=service, group=group).set(seconds)
            self.service_check_duration.labels(service=service).observe(seconds)
        if status in _STATUS_VALUES:
            self.service_up.labels(service=service, group=group).set(_STATUS_VALUES[status])
        self.service_degraded.labels(service=service, group=group).set(
            1 if status == ServiceStatus.DEGRADED else 0
        )

    def forget_service(self, service: str, group: str) -> None:
        for metric in (self.service_up, self.service_degraded, self.service_response_time):
            with contextlib.suppress(KeyError):
                metric.remove(service, group)

    def record_alert_counts(self, counts: dict[AlertSeverity, int]) -> None:
        for severity in AlertSeverity:
            self.active_alerts.labels(severity=severity.value).set(counts.get(severity, 0))
