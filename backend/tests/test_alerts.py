"""Alert engine tests."""

from __future__ import annotations

from datetime import UTC, datetime

from app.models import (
    AlertSeverity,
    AlertStatus,
    ServiceState,
    ServiceStatus,
    SystemSnapshot,
)
from app.monitoring.alerts import AlertEngine
from tests.conftest import error_500, make_service, ok


def snapshot(cpu: float = 10, memory: float = 10, disk: float = 10) -> SystemSnapshot:
    return SystemSnapshot(
        timestamp=datetime.now(UTC),
        cpu_percent=cpu,
        cpu_per_core=[cpu],
        memory_percent=memory,
        memory_used_bytes=1,
        memory_total_bytes=2,
        memory_available_bytes=1,
        swap_percent=None,
        disk_percent=disk,
        disk_used_bytes=1,
        disk_total_bytes=2,
        network_sent_bytes_per_sec=0,
        network_recv_bytes_per_sec=0,
        load_average=None,
        process_count=1,
    )


def active(engine: AlertEngine):
    return engine.list_alerts(AlertStatus.ACTIVE)


def test_cpu_alert_requires_sustained_breach(thresholds, telemetry):
    engine = AlertEngine(thresholds, telemetry)
    engine.evaluate_system(snapshot(cpu=75))
    assert active(engine) == []
    engine.evaluate_system(snapshot(cpu=76))
    alerts = active(engine)
    assert len(alerts) == 1
    assert alerts[0].rule == "cpu_usage"
    assert alerts[0].severity == AlertSeverity.WARNING
    assert alerts[0].threshold == 70
    assert alerts[0].value == 76


def test_system_alert_text_keeps_metric_acronyms(thresholds, telemetry):
    # The dashboard localises these messages by pattern (frontend/src/i18n/server-text.ts),
    # so their wording is part of the API contract.
    engine = AlertEngine(thresholds, telemetry)
    for _ in range(thresholds.sustain_samples):
        engine.evaluate_system(snapshot(cpu=76, memory=10, disk=10))
    (alert,) = active(engine)
    assert alert.title == "High CPU utilisation"
    assert alert.message == "CPU utilisation is 76.0%, above the warning threshold of 70%"


def test_short_spike_does_not_alert(thresholds, telemetry):
    engine = AlertEngine(thresholds, telemetry)
    engine.evaluate_system(snapshot(cpu=99))
    engine.evaluate_system(snapshot(cpu=10))
    engine.evaluate_system(snapshot(cpu=99))
    assert active(engine) == []


def test_cpu_alert_escalates_in_place_and_resolves(thresholds, telemetry):
    engine = AlertEngine(thresholds, telemetry)
    engine.evaluate_system(snapshot(cpu=80))
    engine.evaluate_system(snapshot(cpu=80))
    alert = active(engine)[0]
    engine.acknowledge(alert.id)
    engine.evaluate_system(snapshot(cpu=95))
    escalated = active(engine)
    assert len(escalated) == 1
    assert escalated[0].id == alert.id
    assert escalated[0].severity == AlertSeverity.CRITICAL
    assert escalated[0].acknowledged is False  # escalation re-arms the alert

    engine.evaluate_system(snapshot(cpu=20))
    assert active(engine) == []
    resolved = engine.list_alerts(AlertStatus.RESOLVED)
    assert resolved[0].id == alert.id
    assert resolved[0].resolved_at is not None


def test_memory_and_disk_alerts(thresholds, telemetry):
    engine = AlertEngine(thresholds, telemetry)
    for _ in range(2):
        engine.evaluate_system(snapshot(memory=97, disk=90))
    rules = {a.rule: a.severity for a in active(engine)}
    assert rules == {
        "memory_usage": AlertSeverity.CRITICAL,
        "disk_usage": AlertSeverity.WARNING,
    }


def _state(status: ServiceStatus, **kwargs) -> ServiceState:
    return ServiceState(definition=make_service(), status=status, **kwargs)


def test_service_down_alert_lifecycle(thresholds, telemetry):
    engine = AlertEngine(thresholds, telemetry)
    engine.evaluate_service(_state(ServiceStatus.DOWN, consecutive_failures=2, last_error="boom"))
    alerts = active(engine)
    assert len(alerts) == 1
    assert alerts[0].rule == "service_down"
    assert alerts[0].severity == AlertSeverity.CRITICAL
    assert "boom" in alerts[0].message

    engine.evaluate_service(_state(ServiceStatus.UP))
    assert active(engine) == []
    assert engine.summary().resolved_last_24h == 1


def test_latency_alert_needs_consecutive_slow_checks(thresholds, telemetry):
    engine = AlertEngine(thresholds, telemetry)
    engine.evaluate_service(
        _state(ServiceStatus.DEGRADED, consecutive_slow=1, last_response_time_ms=900)
    )
    assert active(engine) == []
    engine.evaluate_service(
        _state(ServiceStatus.DEGRADED, consecutive_slow=2, last_response_time_ms=900)
    )
    alerts = active(engine)
    assert alerts[0].rule == "service_latency"
    assert alerts[0].severity == AlertSeverity.WARNING


def test_transient_failure_does_not_alert(thresholds, telemetry):
    engine = AlertEngine(thresholds, telemetry)
    engine.evaluate_service(_state(ServiceStatus.DEGRADED, consecutive_failures=1))
    assert active(engine) == []


def test_summary_and_telemetry(thresholds, telemetry):
    engine = AlertEngine(thresholds, telemetry)
    for _ in range(2):
        engine.evaluate_system(snapshot(cpu=95, memory=85))
    summary = engine.summary()
    assert summary.active == 2
    assert summary.critical == 1
    assert summary.warning == 1
    assert telemetry.active_alerts.labels(severity="critical")._value.get() == 1


def test_alertmanager_webhook_firing_and_resolved(thresholds, telemetry):
    engine = AlertEngine(thresholds, telemetry)
    payload = {
        "version": "4",
        "status": "firing",
        "alerts": [
            {
                "status": "firing",
                "fingerprint": "abc123",
                "labels": {
                    "alertname": "RIQBServiceDown",
                    "severity": "critical",
                    "service": "demo-search",
                },
                "annotations": {"summary": "Search is down", "description": "No response"},
                "startsAt": "2026-01-01T10:00:00Z",
                "endsAt": "0001-01-01T00:00:00Z",
            }
        ],
    }
    assert engine.ingest_alertmanager(payload) == 1
    alert = active(engine)[0]
    assert alert.source == "alertmanager"
    assert alert.target == "demo-search"
    assert alert.title == "Search is down"
    assert alert.started_at == datetime(2026, 1, 1, 10, tzinfo=UTC)

    payload["alerts"][0]["status"] = "resolved"
    payload["alerts"][0]["endsAt"] = "2026-01-01T10:05:00Z"
    engine.ingest_alertmanager(payload)
    assert active(engine) == []
    assert engine.list_alerts(AlertStatus.RESOLVED)[0].resolved_at == datetime(
        2026, 1, 1, 10, 5, tzinfo=UTC
    )


def test_history_bounded_but_active_alerts_kept(thresholds, telemetry):
    engine = AlertEngine(thresholds, telemetry, history_size=10)
    for i in range(15):
        engine.evaluate_service(
            ServiceState(
                definition=make_service(id=f"svc-{i:02d}"),
                status=ServiceStatus.DOWN,
                consecutive_failures=2,
            )
        )
    assert len(active(engine)) == 15


# --------------------------------------------------------------------------- #
# Alerts API & integration with the service monitor
# --------------------------------------------------------------------------- #


def test_service_downtime_raises_alert_via_api(client, fake_backend):
    fake_backend.queue(error_500, error_500)
    client.post("/api/services/svc-a/check")
    assert client.get("/api/alerts", params={"status": "active"}).json() == []
    client.post("/api/services/svc-a/check")

    alerts = client.get("/api/alerts", params={"status": "active"}).json()
    assert len(alerts) == 1
    assert alerts[0]["rule"] == "service_down"
    assert alerts[0]["target"] == "svc-a"

    summary = client.get("/api/alerts/summary").json()
    assert summary["critical"] == 1
    assert client.get("/api/overview").json()["health"] == "critical"

    ack = client.post(f"/api/alerts/{alerts[0]['id']}/acknowledge").json()
    assert ack["acknowledged"] is True

    fake_backend.queue(ok)
    client.post("/api/services/svc-a/check")
    assert client.get("/api/alerts", params={"status": "active"}).json() == []
    resolved = client.get("/api/alerts", params={"status": "resolved"}).json()
    assert resolved[0]["id"] == alerts[0]["id"]


def test_deleting_service_resolves_its_alerts(client, fake_backend):
    fake_backend.queue(error_500, error_500)
    client.post("/api/services/svc-a/check")
    client.post("/api/services/svc-a/check")
    client.delete("/api/services/svc-a")
    assert client.get("/api/alerts", params={"status": "active"}).json() == []


def test_alerts_api_errors(client):
    assert client.post("/api/alerts/unknown/acknowledge").status_code == 404
    assert client.get("/api/alerts", params={"status": "bogus"}).status_code == 422


def test_alertmanager_webhook_endpoint(client):
    payload = {
        "alerts": [
            {
                "status": "firing",
                "fingerprint": "f1",
                "labels": {"alertname": "HostHighCpu", "severity": "warning"},
                "annotations": {"summary": "CPU high"},
            }
        ]
    }
    assert client.post("/api/alertmanager/webhook", json=payload).json() == {"processed": 1}
    alerts = client.get("/api/alerts").json()
    assert alerts[0]["source"] == "alertmanager"
