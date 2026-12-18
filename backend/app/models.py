"""Pydantic schemas shared by the API, the collectors and the alert engine."""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, Field, HttpUrl, field_validator, model_validator

# --------------------------------------------------------------------------- #
# System metrics
# --------------------------------------------------------------------------- #


class DiskPartition(BaseModel):
    mountpoint: str
    device: str
    fstype: str
    total_bytes: int
    used_bytes: int
    free_bytes: int
    percent: float


class SystemSnapshot(BaseModel):
    """A single point-in-time measurement of the host, collected with psutil."""

    timestamp: datetime
    cpu_percent: float
    cpu_per_core: list[float]
    memory_percent: float
    memory_used_bytes: int
    memory_total_bytes: int
    memory_available_bytes: int
    swap_percent: float | None = Field(
        default=None, description="null when the platform does not expose swap usage"
    )
    disk_percent: float
    disk_used_bytes: int
    disk_total_bytes: int
    network_sent_bytes_per_sec: float
    network_recv_bytes_per_sec: float
    load_average: list[float] | None = Field(
        default=None, description="1/5/15 minute load average; null when unavailable"
    )
    process_count: int


class MetricPoint(BaseModel):
    timestamp: datetime
    cpu_percent: float
    memory_percent: float
    disk_percent: float
    network_sent_bytes_per_sec: float
    network_recv_bytes_per_sec: float


class SystemInfo(BaseModel):
    hostname: str
    platform: str
    platform_release: str
    architecture: str
    python_version: str
    cpu_count_logical: int
    cpu_count_physical: int | None
    boot_time: datetime
    uptime_seconds: float


class MetricsHistory(BaseModel):
    interval_seconds: float
    points: list[MetricPoint]


# --------------------------------------------------------------------------- #
# Services
# --------------------------------------------------------------------------- #


class ServiceStatus(StrEnum):
    UP = "up"
    DEGRADED = "degraded"
    DOWN = "down"
    PENDING = "pending"


class ServiceDefinition(BaseModel):
    """Static configuration of a monitored HTTP endpoint."""

    id: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{1,62}$")
    name: str = Field(min_length=1, max_length=80)
    url: HttpUrl
    method: str = Field(default="GET", pattern=r"^(GET|HEAD)$")
    interval_seconds: float = Field(default=15.0, ge=2.0, le=3600.0)
    timeout_seconds: float = Field(default=5.0, gt=0.0, le=60.0)
    expected_status: list[int] = Field(default_factory=lambda: [200])
    latency_threshold_ms: float = Field(default=800.0, gt=0)
    failure_threshold: int = Field(
        default=2, ge=1, le=20, description="Consecutive failures before DOWN"
    )
    group: str = "default"
    description: str = ""
    demo: bool = False

    @field_validator("url")
    @classmethod
    def _deny_credentials(cls, url: HttpUrl) -> HttpUrl:
        # Credentials in a URL would be returned by the API, shown in the UI
        # and written to logs. Monitor an endpoint that needs no secret instead.
        if url.username is not None or url.password is not None:
            raise ValueError("Service URLs cannot contain credentials")
        return url

    @field_validator("expected_status")
    @classmethod
    def _valid_status_codes(cls, codes: list[int]) -> list[int]:
        if not codes:
            raise ValueError("expected_status must contain at least one code")
        for code in codes:
            if not 100 <= code <= 599:
                raise ValueError(f"invalid HTTP status code: {code}")
        return codes

    @model_validator(mode="after")
    def _timeout_below_interval(self) -> ServiceDefinition:
        if self.timeout_seconds >= self.interval_seconds:
            raise ValueError("timeout_seconds must be lower than interval_seconds")
        return self


class CheckResult(BaseModel):
    timestamp: datetime
    success: bool
    status_code: int | None = None
    response_time_ms: float | None = None
    error: str | None = None


class ServiceState(BaseModel):
    definition: ServiceDefinition
    status: ServiceStatus = ServiceStatus.PENDING
    last_checked: datetime | None = None
    last_success: datetime | None = None
    last_failure: datetime | None = None
    last_status_code: int | None = None
    last_response_time_ms: float | None = None
    last_error: str | None = None
    consecutive_failures: int = 0
    consecutive_slow: int = 0
    total_checks: int = 0
    total_failures: int = 0
    uptime_percent: float | None = None
    avg_response_time_ms: float | None = None


class ServiceDetail(ServiceState):
    history: list[CheckResult] = Field(default_factory=list)


# --------------------------------------------------------------------------- #
# Alerts
# --------------------------------------------------------------------------- #


class AlertSeverity(StrEnum):
    INFO = "info"
    WARNING = "warning"
    CRITICAL = "critical"


class AlertStatus(StrEnum):
    ACTIVE = "active"
    RESOLVED = "resolved"


class Alert(BaseModel):
    id: str
    rule: str
    target: str
    severity: AlertSeverity
    status: AlertStatus = AlertStatus.ACTIVE
    source: str = "riqb"
    title: str
    message: str
    value: float | None = None
    threshold: float | None = None
    started_at: datetime
    updated_at: datetime
    resolved_at: datetime | None = None
    acknowledged: bool = False
    acknowledged_at: datetime | None = None


class AlertSummary(BaseModel):
    active: int
    critical: int
    warning: int
    info: int
    resolved_last_24h: int


# --------------------------------------------------------------------------- #
# Settings & overview
# --------------------------------------------------------------------------- #


class Thresholds(BaseModel):
    cpu_warning: float = Field(ge=1, le=100)
    cpu_critical: float = Field(ge=1, le=100)
    memory_warning: float = Field(ge=1, le=100)
    memory_critical: float = Field(ge=1, le=100)
    disk_warning: float = Field(ge=1, le=100)
    disk_critical: float = Field(ge=1, le=100)
    sustain_samples: int = Field(ge=1, le=100)

    @model_validator(mode="after")
    def _warning_below_critical(self) -> Thresholds:
        for metric in ("cpu", "memory", "disk"):
            if getattr(self, f"{metric}_warning") >= getattr(self, f"{metric}_critical"):
                raise ValueError(f"{metric}_warning must be lower than {metric}_critical")
        return self


class Integrations(BaseModel):
    grafana_url: str
    prometheus_url: str
    alertmanager_url: str


class RuntimeSettings(BaseModel):
    environment: str
    version: str
    sample_interval_seconds: float
    history_size: int
    thresholds: Thresholds
    integrations: Integrations


class HealthState(StrEnum):
    PENDING = "pending"  # nothing wrong, but some services have not been checked yet
    HEALTHY = "healthy"
    DEGRADED = "degraded"
    CRITICAL = "critical"


class ServiceCounts(BaseModel):
    total: int
    up: int
    degraded: int
    down: int
    pending: int


class Overview(BaseModel):
    timestamp: datetime
    health: HealthState
    health_reasons: list[str]
    cpu_percent: float
    memory_percent: float
    disk_percent: float
    uptime_seconds: float
    services: ServiceCounts
    alerts: AlertSummary


class HealthResponse(BaseModel):
    status: str
    version: str
    uptime_seconds: float
    timestamp: datetime
