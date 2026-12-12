"""Generate the provisioned CloudPulse Grafana dashboard.

Run from the repository root:

    python infra/grafana/generate_dashboard.py

The output (infra/grafana/dashboards/cloudpulse-overview.json) is committed, so
Grafana can provision it without running this script. Keeping the source in
Python makes the panel grid and queries easy to review and change.
"""

from __future__ import annotations

import json
from pathlib import Path

DS = {"type": "prometheus", "uid": "prometheus"}
CPU, MEM, DISK = "#338ced", "#e76624", "#00a888"
GOOD, WARN, CRIT = "#0aac23", "#fbb315", "#dc3c3d"

_next_id = 0


def pid() -> int:
    global _next_id
    _next_id += 1
    return _next_id


def target(expr: str, legend: str = "", ref: str = "A", instant: bool = False) -> dict:
    t = {"datasource": DS, "expr": expr, "legendFormat": legend, "refId": ref}
    if instant:
        t["instant"] = True
        t["range"] = False
    return t


def thresholds(*steps: tuple[float | None, str]) -> dict:
    return {"mode": "absolute", "steps": [{"color": c, "value": v} for v, c in steps]}


def row(title: str, y: int) -> dict:
    return {
        "type": "row",
        "id": pid(),
        "title": title,
        "collapsed": False,
        "gridPos": {"h": 1, "w": 24, "x": 0, "y": y},
        "panels": [],
    }


def gauge(title: str, expr: str, color: str, warn: float, crit: float, x: int, y: int) -> dict:
    return {
        "type": "gauge",
        "id": pid(),
        "title": title,
        "datasource": DS,
        "gridPos": {"h": 6, "w": 4, "x": x, "y": y},
        "targets": [target(expr, instant=True)],
        "fieldConfig": {
            "defaults": {
                "unit": "percent",
                "min": 0,
                "max": 100,
                "decimals": 1,
                "thresholds": thresholds((None, color), (warn, WARN), (crit, CRIT)),
            },
            "overrides": [],
        },
        "options": {
            "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
            "showThresholdMarkers": True,
            "showThresholdLabels": False,
        },
    }


def stat(
    title: str,
    expr: str,
    x: int,
    y: int,
    unit: str = "none",
    steps: tuple = ((None, "#9aa6b8"),),
    w: int = 4,
    description: str = "",
) -> dict:
    return {
        "type": "stat",
        "id": pid(),
        "title": title,
        "description": description,
        "datasource": DS,
        "gridPos": {"h": 6, "w": w, "x": x, "y": y},
        "targets": [target(expr, instant=True)],
        "fieldConfig": {
            "defaults": {"unit": unit, "thresholds": thresholds(*steps), "color": {"mode": "thresholds"}},
            "overrides": [],
        },
        "options": {
            "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
            "colorMode": "value",
            "graphMode": "none",
            "justifyMode": "center",
            "textMode": "value",
            "orientation": "auto",
        },
    }


def timeseries(
    title: str,
    targets: list[dict],
    x: int,
    y: int,
    w: int = 12,
    h: int = 8,
    unit: str = "percent",
    max_: float | None = 100,
    overrides: list | None = None,
    threshold_steps: tuple | None = None,
    description: str = "",
) -> dict:
    defaults: dict = {
        "unit": unit,
        "min": 0,
        "custom": {
            "drawStyle": "line",
            "lineWidth": 2,
            "fillOpacity": 12,
            "gradientMode": "opacity",
            "showPoints": "never",
            "spanNulls": True,
            "axisSoftMin": 0,
        },
        "color": {"mode": "palette-classic"},
    }
    if max_ is not None:
        defaults["max"] = max_
    if threshold_steps:
        defaults["thresholds"] = thresholds(*threshold_steps)
        defaults["custom"]["thresholdsStyle"] = {"mode": "dashed"}
    return {
        "type": "timeseries",
        "id": pid(),
        "title": title,
        "description": description,
        "datasource": DS,
        "gridPos": {"h": h, "w": w, "x": x, "y": y},
        "targets": targets,
        "fieldConfig": {"defaults": defaults, "overrides": overrides or []},
        "options": {
            "legend": {"displayMode": "list", "placement": "bottom", "showLegend": True},
            "tooltip": {"mode": "multi", "sort": "desc"},
        },
    }


def color_override(name: str, color: str) -> dict:
    return {
        "matcher": {"id": "byName", "options": name},
        "properties": [{"id": "color", "value": {"mode": "fixed", "fixedColor": color}}],
    }


def build() -> dict:
    panels: list[dict] = []
    y = 0

    panels.append(row("Infrastructure health", y))
    y += 1
    panels += [
        gauge("CPU utilization", "cloudpulse_cpu_usage_percent", CPU, 75, 90, 0, y),
        gauge("Memory utilization", "cloudpulse_memory_usage_percent", MEM, 80, 92, 4, y),
        gauge("Disk utilization", "cloudpulse_disk_usage_percent", DISK, 85, 95, 8, y),
        stat("Host uptime", "cloudpulse_system_uptime_seconds", 12, y, unit="s"),
        stat(
            "Healthy services",
            "sum(cloudpulse_service_up) - sum(cloudpulse_service_degraded)",
            16,
            y,
            steps=((None, GOOD),),
            description="Services whose latest checks pass within their latency threshold",
        ),
        stat(
            "Active alerts",
            "sum(cloudpulse_active_alerts)",
            20,
            y,
            steps=((None, GOOD), (1, WARN)),
            description="Alerts currently firing in the CloudPulse alert engine",
        ),
    ]
    y += 6

    panels.append(
        timeseries(
            "CPU & memory utilization",
            [
                target("cloudpulse_cpu_usage_percent", "CPU", "A"),
                target("cloudpulse_memory_usage_percent", "Memory", "B"),
            ],
            0,
            y,
            overrides=[color_override("CPU", CPU), color_override("Memory", MEM)],
            threshold_steps=((None, "transparent"), (90, CRIT)),
        )
    )
    panels.append(
        timeseries(
            "Network throughput",
            [
                target("cloudpulse_network_receive_bytes_per_second", "Received", "A"),
                target("cloudpulse_network_transmit_bytes_per_second", "Transmitted", "B"),
            ],
            12,
            y,
            unit="Bps",
            max_=None,
            overrides=[color_override("Received", CPU), color_override("Transmitted", MEM)],
        )
    )
    y += 8

    panels.append(
        timeseries(
            "Per-core CPU utilization",
            [target("cloudpulse_cpu_core_usage_percent", "core {{core}}")],
            0,
            y,
            w=16,
        )
    )
    panels.append(
        timeseries(
            "Disk utilization",
            [target("cloudpulse_disk_usage_percent", "Disk")],
            16,
            y,
            w=8,
            overrides=[color_override("Disk", DISK)],
            threshold_steps=((None, "transparent"), (85, WARN), (95, CRIT)),
        )
    )
    y += 8

    panels.append(row("Service health", y))
    y += 1
    panels.append(
        {
            "type": "state-timeline",
            "id": pid(),
            "title": "Service availability",
            "description": "1 = answering health checks, 0 = down",
            "datasource": DS,
            "gridPos": {"h": 9, "w": 24, "x": 0, "y": y},
            "targets": [target("max by (service) (cloudpulse_service_up)", "{{service}}")],
            "fieldConfig": {
                "defaults": {
                    "color": {"mode": "thresholds"},
                    "thresholds": thresholds((None, CRIT), (1, GOOD)),
                    "mappings": [
                        {
                            "type": "value",
                            "options": {
                                "0": {"text": "Down", "color": CRIT, "index": 0},
                                "1": {"text": "Up", "color": GOOD, "index": 1},
                            },
                        }
                    ],
                    "custom": {"fillOpacity": 80, "lineWidth": 0},
                },
                "overrides": [],
            },
            "options": {
                "showValue": "never",
                "mergeValues": True,
                "rowHeight": 0.85,
                "alignValue": "left",
                "legend": {"displayMode": "list", "placement": "bottom", "showLegend": True},
                "tooltip": {"mode": "single"},
            },
        }
    )
    y += 9

    panels.append(
        timeseries(
            "Health check response time",
            [target("max by (service) (cloudpulse_service_response_time_seconds)", "{{service}}")],
            0,
            y,
            unit="s",
            max_=None,
            threshold_steps=((None, "transparent"), (0.6, WARN)),
        )
    )
    panels.append(
        timeseries(
            "p95 check latency (5m)",
            [
                target(
                    "histogram_quantile(0.95, sum by (le, service) "
                    "(rate(cloudpulse_service_check_duration_seconds_bucket[5m])))",
                    "{{service}}",
                )
            ],
            12,
            y,
            unit="s",
            max_=None,
        )
    )
    y += 8

    panels.append(
        timeseries(
            "Health check failure ratio (10m)",
            [
                target(
                    'sum by (service) (rate(cloudpulse_service_checks_total{result="failure"}[10m]))'
                    " / sum by (service) (rate(cloudpulse_service_checks_total[10m]))",
                    "{{service}}",
                )
            ],
            0,
            y,
            unit="percentunit",
            max_=1,
        )
    )
    panels.append(
        timeseries(
            "Active alerts by severity",
            [target("sum by (severity) (cloudpulse_active_alerts)", "{{severity}}")],
            12,
            y,
            unit="none",
            max_=None,
            overrides=[
                color_override("critical", CRIT),
                color_override("warning", WARN),
                color_override("info", CPU),
            ],
        )
    )
    y += 8

    panels.append(row("Monitoring stack", y))
    y += 1
    panels.append(
        {
            "type": "table",
            "id": pid(),
            "title": "Scrape targets",
            "datasource": DS,
            "gridPos": {"h": 7, "w": 24, "x": 0, "y": y},
            "targets": [{**target("up", instant=True), "format": "table"}],
            "transformations": [
                {
                    "id": "organize",
                    "options": {
                        "excludeByName": {"Time": True, "__name__": True, "stack": True},
                        "renameByName": {"Value": "Up"},
                    },
                }
            ],
            "fieldConfig": {
                "defaults": {
                    "mappings": [
                        {
                            "type": "value",
                            "options": {
                                "0": {"text": "DOWN", "color": CRIT},
                                "1": {"text": "UP", "color": GOOD},
                            },
                        }
                    ]
                },
                "overrides": [
                    {
                        "matcher": {"id": "byName", "options": "Up"},
                        "properties": [
                            {"id": "custom.cellOptions", "value": {"type": "color-background"}}
                        ],
                    }
                ],
            },
            "options": {"showHeader": True},
        }
    )

    return {
        "uid": "cloudpulse-overview",
        "title": "CloudPulse — Infrastructure Overview",
        "description": "Host metrics, service health and alerts exported by the CloudPulse backend.",
        "tags": ["cloudpulse", "infrastructure", "monitoring"],
        "timezone": "browser",
        "editable": True,
        "graphTooltip": 1,
        "refresh": "10s",
        "time": {"from": "now-30m", "to": "now"},
        "timepicker": {"refresh_intervals": ["5s", "10s", "30s", "1m", "5m"]},
        "schemaVersion": 41,
        "version": 1,
        "templating": {"list": []},
        "annotations": {
            "list": [
                {
                    "builtIn": 1,
                    "datasource": {"type": "grafana", "uid": "-- Grafana --"},
                    "enable": True,
                    "hide": True,
                    "iconColor": "rgba(0, 211, 255, 1)",
                    "name": "Annotations & Alerts",
                    "type": "dashboard",
                }
            ]
        },
        "links": [],
        "panels": panels,
    }


if __name__ == "__main__":
    out = Path(__file__).parent / "dashboards" / "cloudpulse-overview.json"
    out.write_text(json.dumps(build(), indent=2) + "\n", encoding="utf-8")
    print(f"wrote {out}")
