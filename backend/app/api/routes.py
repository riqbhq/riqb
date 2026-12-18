"""REST API routes."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

from app import __version__
from app.core import RiqbPlatform
from app.models import (
    Alert,
    AlertStatus,
    AlertSummary,
    CheckResult,
    DiskPartition,
    HealthResponse,
    MetricsHistory,
    Overview,
    RuntimeSettings,
    ServiceDefinition,
    ServiceDetail,
    ServiceState,
    SystemInfo,
    SystemSnapshot,
    Thresholds,
)


def get_platform(request: Request) -> RiqbPlatform:
    return request.app.state.riqb


Platform = Annotated[RiqbPlatform, Depends(get_platform)]

router = APIRouter(prefix="/api")
metrics_router = APIRouter()


# --------------------------------------------------------------------------- #
# Health & Prometheus
# --------------------------------------------------------------------------- #


@router.get("/health", response_model=HealthResponse, tags=["Health"])
def health(platform: Platform) -> HealthResponse:
    """Liveness probe for the RIQB API itself."""
    return HealthResponse(
        status="ok",
        version=__version__,
        uptime_seconds=round(platform.uptime_seconds, 1),
        timestamp=platform.now(),
    )


@metrics_router.get("/metrics", tags=["Health"], response_class=Response)
def prometheus_metrics(platform: Platform) -> Response:
    """Prometheus exposition endpoint."""
    return Response(generate_latest(platform.telemetry.registry), media_type=CONTENT_TYPE_LATEST)


# --------------------------------------------------------------------------- #
# Overview & infrastructure metrics
# --------------------------------------------------------------------------- #


@router.get("/overview", response_model=Overview, tags=["Overview"])
def overview(platform: Platform) -> Overview:
    """Headline infrastructure health used by the dashboard landing page."""
    return platform.overview()


@router.get("/metrics/current", response_model=SystemSnapshot, tags=["Metrics"])
def current_metrics(platform: Platform) -> SystemSnapshot:
    """Most recent host measurement."""
    return platform.collector.latest()


@router.get("/metrics/history", response_model=MetricsHistory, tags=["Metrics"])
def metrics_history(
    platform: Platform,
    window: Annotated[
        int, Query(ge=30, le=86_400, description="Look-back window in seconds")
    ] = 900,
) -> MetricsHistory:
    """Historical CPU, memory, disk and network samples within ``window``."""
    return MetricsHistory(
        interval_seconds=platform.settings.sample_interval_seconds,
        points=platform.collector.points(window),
    )


@router.get("/system", response_model=SystemInfo, tags=["Metrics"])
def system_info(platform: Platform) -> SystemInfo:
    """Static information about the monitored host."""
    return platform.collector.info()


@router.get("/system/disks", response_model=list[DiskPartition], tags=["Metrics"])
def disks(platform: Platform) -> list[DiskPartition]:
    """Utilisation of every mounted partition."""
    return platform.collector.partitions()


# --------------------------------------------------------------------------- #
# Services
# --------------------------------------------------------------------------- #


def _service_or_404(platform: RiqbPlatform, service_id: str) -> ServiceState:
    state = platform.services.get(service_id)
    if state is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Service '{service_id}' not found")
    return state


@router.get("/services", response_model=list[ServiceDetail], tags=["Services"])
def list_services(
    platform: Platform,
    history_limit: Annotated[
        int, Query(ge=0, le=500, description="Recent checks to include per service")
    ] = 0,
) -> list[ServiceDetail]:
    result = []
    for state in platform.services.list_services():
        history = platform.services.history(state.definition.id) if history_limit else []
        result.append(
            ServiceDetail(**state.model_dump(), history=history[-history_limit:] if history else [])
        )
    return result


@router.post(
    "/services",
    response_model=ServiceState,
    status_code=status.HTTP_201_CREATED,
    tags=["Services"],
)
async def create_service(platform: Platform, definition: ServiceDefinition) -> ServiceState:
    """Register a new HTTP endpoint to monitor (kept in memory until restart)."""
    # Async on purpose: adding a service starts its check loop with
    # asyncio.create_task, which needs the running event loop. A sync handler
    # runs in a worker thread, where that fails with a 500 and leaves the
    # service registered but never checked.
    if platform.services.get(definition.id) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Service '{definition.id}' already exists")
    return platform.services.add(definition)


@router.get("/services/{service_id}", response_model=ServiceDetail, tags=["Services"])
def get_service(platform: Platform, service_id: str) -> ServiceDetail:
    _service_or_404(platform, service_id)
    detail = platform.services.detail(service_id)
    assert detail is not None
    return detail


@router.get("/services/{service_id}/history", response_model=list[CheckResult], tags=["Services"])
def service_history(platform: Platform, service_id: str) -> list[CheckResult]:
    _service_or_404(platform, service_id)
    return platform.services.history(service_id)


@router.post("/services/{service_id}/check", response_model=CheckResult, tags=["Services"])
async def run_check(platform: Platform, service_id: str) -> CheckResult:
    """Run a health check immediately, outside the regular schedule."""
    _service_or_404(platform, service_id)
    return await platform.services.check(service_id)


@router.delete("/services/{service_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["Services"])
async def delete_service(platform: Platform, service_id: str) -> Response:
    _service_or_404(platform, service_id)
    await platform.services.remove(service_id)
    platform.alerts.forget_service(service_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --------------------------------------------------------------------------- #
# Alerts
# --------------------------------------------------------------------------- #


@router.get("/alerts", response_model=list[Alert], tags=["Alerts"])
def list_alerts(
    platform: Platform,
    alert_status: Annotated[AlertStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 200,
) -> list[Alert]:
    return platform.alerts.list_alerts(alert_status)[:limit]


@router.get("/alerts/summary", response_model=AlertSummary, tags=["Alerts"])
def alert_summary(platform: Platform) -> AlertSummary:
    return platform.alerts.summary()


@router.post("/alerts/{alert_id}/acknowledge", response_model=Alert, tags=["Alerts"])
def acknowledge_alert(platform: Platform, alert_id: str) -> Alert:
    alert = platform.alerts.acknowledge(alert_id)
    if alert is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Alert '{alert_id}' not found")
    return alert


@router.post("/alertmanager/webhook", tags=["Alerts"])
def alertmanager_webhook(platform: Platform, payload: dict[str, Any]) -> dict[str, int]:
    """Receiver for Alertmanager's webhook notifications."""
    return {"processed": platform.alerts.ingest_alertmanager(payload)}


# --------------------------------------------------------------------------- #
# Settings
# --------------------------------------------------------------------------- #


@router.get("/settings", response_model=RuntimeSettings, tags=["Settings"])
def get_runtime_settings(platform: Platform) -> RuntimeSettings:
    return platform.runtime_settings()


@router.put("/settings/thresholds", response_model=Thresholds, tags=["Settings"])
def update_thresholds(platform: Platform, thresholds: Thresholds) -> Thresholds:
    """Update alert thresholds at runtime (kept in memory until restart)."""
    platform.alerts.thresholds = thresholds
    return thresholds
