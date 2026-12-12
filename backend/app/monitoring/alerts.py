"""Alert evaluation and lifecycle management.

The engine turns raw measurements into alerts:

* **System thresholds** — CPU, memory and disk utilisation. A threshold must be
  breached for ``sustain_samples`` consecutive samples before an alert fires,
  which suppresses flapping on short spikes. An alert escalates from
  ``warning`` to ``critical`` in place, and resolves as soon as the value
  drops back under the warning threshold.
* **Service health** — a service that is ``down`` raises a critical alert; a
  service that answers but is slower than its latency threshold raises a
  warning.
* **Alertmanager** — alerts evaluated by Prometheus and routed through
  Alertmanager are received on a webhook and tracked alongside the rest.
"""

from __future__ import annotations

import uuid
from collections import deque
from datetime import UTC, datetime, timedelta
from typing import Any

from app.models import (
    Alert,
    AlertSeverity,
    AlertStatus,
    AlertSummary,
    ServiceState,
    ServiceStatus,
    SystemSnapshot,
    Thresholds,
)
from app.telemetry import Telemetry

LATENCY_SUSTAIN_CHECKS = 2

_SYSTEM_METRICS = {
    "cpu": ("cpu_percent", "CPU utilisation"),
    "memory": ("memory_percent", "Memory utilisation"),
    "disk": ("disk_percent", "Disk utilisation"),
}


def _parse_time(value: Any) -> datetime | None:
    if not value or not isinstance(value, str) or value.startswith("0001-"):
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


class AlertEngine:
    def __init__(
        self, thresholds: Thresholds, telemetry: Telemetry, history_size: int = 500
    ) -> None:
        self.thresholds = thresholds
        self._telemetry = telemetry
        self._active: dict[str, Alert] = {}
        self._history: deque[Alert] = deque(maxlen=history_size)
        self._breach_counts: dict[str, int] = {}

    # ------------------------------------------------------------------ #
    # Lifecycle helpers
    # ------------------------------------------------------------------ #

    def _fire(
        self,
        key: str,
        *,
        rule: str,
        target: str,
        severity: AlertSeverity,
        title: str,
        message: str,
        value: float | None = None,
        threshold: float | None = None,
        source: str = "cloudpulse",
        started_at: datetime | None = None,
    ) -> Alert:
        now = datetime.now(UTC)
        alert = self._active.get(key)
        if alert is not None:
            if alert.severity != severity:
                # Escalation or de-escalation re-arms acknowledgement.
                alert.acknowledged = False
                alert.acknowledged_at = None
            alert.severity = severity
            alert.title = title
            alert.message = message
            alert.value = value
            alert.threshold = threshold
            alert.updated_at = now
            return alert

        alert = Alert(
            id=uuid.uuid4().hex[:12],
            rule=rule,
            target=target,
            severity=severity,
            source=source,
            title=title,
            message=message,
            value=value,
            threshold=threshold,
            started_at=started_at or now,
            updated_at=now,
        )
        self._active[key] = alert
        self._history.append(alert)
        self._telemetry.alerts_fired.labels(rule=rule, severity=severity.value).inc()
        self._publish_counts()
        return alert

    def _resolve(self, key: str, resolved_at: datetime | None = None) -> Alert | None:
        alert = self._active.pop(key, None)
        if alert is None:
            return None
        now = resolved_at or datetime.now(UTC)
        alert.status = AlertStatus.RESOLVED
        alert.resolved_at = now
        alert.updated_at = now
        self._publish_counts()
        return alert

    def _publish_counts(self) -> None:
        counts: dict[AlertSeverity, int] = {}
        for alert in self._active.values():
            counts[alert.severity] = counts.get(alert.severity, 0) + 1
        self._telemetry.record_alert_counts(counts)

    # ------------------------------------------------------------------ #
    # Evaluation
    # ------------------------------------------------------------------ #

    def evaluate_system(self, snapshot: SystemSnapshot) -> None:
        t = self.thresholds
        for metric, (attribute, label) in _SYSTEM_METRICS.items():
            value: float = getattr(snapshot, attribute)
            warning = getattr(t, f"{metric}_warning")
            critical = getattr(t, f"{metric}_critical")
            key = f"{metric}_usage:host"

            if value >= critical:
                severity, threshold = AlertSeverity.CRITICAL, critical
            elif value >= warning:
                severity, threshold = AlertSeverity.WARNING, warning
            else:
                self._breach_counts[key] = 0
                self._resolve(key)
                continue

            self._breach_counts[key] = self._breach_counts.get(key, 0) + 1
            if self._breach_counts[key] < t.sustain_samples:
                continue
            self._fire(
                key,
                rule=f"{metric}_usage",
                target="host",
                severity=severity,
                title=f"High {label.lower()}",
                message=(
                    f"{label} is {value:.1f}%, above the {severity.value} "
                    f"threshold of {threshold:.0f}%"
                ),
                value=value,
                threshold=threshold,
            )

    def evaluate_service(self, state: ServiceState) -> None:
        d = state.definition
        down_key = f"service_down:{d.id}"
        slow_key = f"service_latency:{d.id}"

        if state.status == ServiceStatus.DOWN:
            self._resolve(slow_key)
            self._fire(
                down_key,
                rule="service_down",
                target=d.id,
                severity=AlertSeverity.CRITICAL,
                title=f"{d.name} is down",
                message=(
                    f"{state.consecutive_failures} consecutive health checks failed. "
                    f"Last error: {state.last_error or 'unknown'}"
                ),
                value=float(state.consecutive_failures),
                threshold=float(d.failure_threshold),
            )
            return

        if state.status == ServiceStatus.UP:
            self._resolve(down_key)
            self._resolve(slow_key)
            return

        if state.status == ServiceStatus.DEGRADED and state.consecutive_failures == 0:
            # Succeeded, but slower than the configured latency threshold. Require
            # LATENCY_SUSTAIN_CHECKS slow checks in a row so one outlier is ignored.
            self._resolve(down_key)
            if state.consecutive_slow < LATENCY_SUSTAIN_CHECKS:
                return
            rt = state.last_response_time_ms or 0.0
            self._fire(
                slow_key,
                rule="service_latency",
                target=d.id,
                severity=AlertSeverity.WARNING,
                title=f"{d.name} is responding slowly",
                message=(
                    f"Response time {rt:.0f} ms exceeds the "
                    f"{d.latency_threshold_ms:.0f} ms threshold"
                ),
                value=rt,
                threshold=d.latency_threshold_ms,
            )

    def forget_service(self, service_id: str) -> None:
        self._resolve(f"service_down:{service_id}")
        self._resolve(f"service_latency:{service_id}")

    def ingest_alertmanager(self, payload: dict[str, Any]) -> int:
        """Process an Alertmanager webhook payload (version 4)."""
        processed = 0
        for item in payload.get("alerts", []) or []:
            labels: dict[str, str] = item.get("labels", {}) or {}
            annotations: dict[str, str] = item.get("annotations", {}) or {}
            name = labels.get("alertname", "PrometheusAlert")
            fingerprint = item.get("fingerprint") or "|".join(
                f"{k}={v}" for k, v in sorted(labels.items())
            )
            key = f"alertmanager:{fingerprint}"
            if item.get("status") == "resolved":
                self._resolve(key, _parse_time(item.get("endsAt")))
            else:
                try:
                    severity = AlertSeverity(labels.get("severity", "warning"))
                except ValueError:
                    severity = AlertSeverity.WARNING
                target = labels.get("service") or labels.get("instance") or labels.get("job", "")
                self._fire(
                    key,
                    rule=name,
                    target=target,
                    severity=severity,
                    source="alertmanager",
                    title=annotations.get("summary", name),
                    message=annotations.get("description", ""),
                    started_at=_parse_time(item.get("startsAt")),
                )
            processed += 1
        return processed

    # ------------------------------------------------------------------ #
    # Queries
    # ------------------------------------------------------------------ #

    def list_alerts(self, status: AlertStatus | None = None) -> list[Alert]:
        alerts = [a for a in self._history if status is None or a.status == status]
        # Active alerts that rotated out of the bounded history stay visible.
        if status in (None, AlertStatus.ACTIVE):
            known = {a.id for a in alerts}
            alerts.extend(a for a in self._active.values() if a.id not in known)
        return sorted(alerts, key=lambda a: a.started_at, reverse=True)

    def get(self, alert_id: str) -> Alert | None:
        for alert in self.list_alerts():
            if alert.id == alert_id:
                return alert
        return None

    def acknowledge(self, alert_id: str) -> Alert | None:
        alert = self.get(alert_id)
        if alert is None:
            return None
        if not alert.acknowledged:
            alert.acknowledged = True
            alert.acknowledged_at = datetime.now(UTC)
        return alert

    def summary(self) -> AlertSummary:
        active = list(self._active.values())
        day_ago = datetime.now(UTC) - timedelta(hours=24)
        resolved = [
            a
            for a in self._history
            if a.status == AlertStatus.RESOLVED and a.resolved_at and a.resolved_at >= day_ago
        ]
        return AlertSummary(
            active=len(active),
            critical=sum(a.severity == AlertSeverity.CRITICAL for a in active),
            warning=sum(a.severity == AlertSeverity.WARNING for a in active),
            info=sum(a.severity == AlertSeverity.INFO for a in active),
            resolved_last_24h=len(resolved),
        )
