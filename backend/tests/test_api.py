"""API endpoint, health endpoint and Prometheus metrics endpoint tests."""

from __future__ import annotations

import psutil
from prometheus_client.parser import text_string_to_metric_families


def test_health_endpoint(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["version"]
    assert body["uptime_seconds"] >= 0


def test_openapi_documents_all_route_groups(client):
    paths = client.get("/openapi.json").json()["paths"]
    for path in (
        "/api/overview",
        "/api/metrics/current",
        "/api/metrics/history",
        "/api/services",
        "/api/alerts",
        "/api/settings",
        "/metrics",
    ):
        assert path in paths


def test_current_metrics_are_real_measurements(client):
    body = client.get("/api/metrics/current").json()
    assert 0 <= body["cpu_percent"] <= 100
    assert 0 <= body["memory_percent"] <= 100
    assert 0 <= body["disk_percent"] <= 100
    # Memory capacity must match what the OS reports to psutil directly.
    assert body["memory_total_bytes"] == psutil.virtual_memory().total
    assert len(body["cpu_per_core"]) == psutil.cpu_count(logical=True)
    assert body["process_count"] > 0


def test_metrics_history_returns_samples(client, platform):
    platform.collect()
    body = client.get("/api/metrics/history", params={"window": 300}).json()
    assert body["interval_seconds"] == 60
    assert len(body["points"]) >= 2
    timestamps = [p["timestamp"] for p in body["points"]]
    assert timestamps == sorted(timestamps)


def test_concurrent_samples_keep_history_ordered(platform):
    import threading

    threads = [threading.Thread(target=platform.collect) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    stamps = [s.timestamp for s in platform.collector.history]
    assert stamps == sorted(stamps)


def test_metrics_history_validates_window(client):
    assert client.get("/api/metrics/history", params={"window": 5}).status_code == 422


def test_system_info_and_disks(client):
    info = client.get("/api/system").json()
    assert info["cpu_count_logical"] >= 1
    assert info["uptime_seconds"] > 0
    disks = client.get("/api/system/disks").json()
    assert isinstance(disks, list)
    for disk in disks:
        assert disk["total_bytes"] >= disk["used_bytes"]


def test_overview_shape(client):
    body = client.get("/api/overview").json()
    assert body["health"] in {"healthy", "degraded", "critical"}
    assert body["services"]["total"] == 1
    assert body["services"]["pending"] == 1
    assert body["uptime_seconds"] > 0
    assert body["health_reasons"]


def test_prometheus_metrics_endpoint(client):
    response = client.get("/metrics")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    families = {f.name: f for f in text_string_to_metric_families(response.text)}
    for name in (
        "cloudpulse_cpu_usage_percent",
        "cloudpulse_memory_usage_percent",
        "cloudpulse_disk_usage_percent",
        "cloudpulse_system_uptime_seconds",
        "cloudpulse_services_monitored",
        "cloudpulse_active_alerts",
    ):
        assert name in families, name
    cpu = families["cloudpulse_cpu_usage_percent"].samples[0].value
    assert 0 <= cpu <= 100
    assert families["cloudpulse_services_monitored"].samples[0].value == 1


def test_prometheus_metrics_reflect_api_values(client):
    current = client.get("/api/metrics/current").json()
    text = client.get("/metrics").text
    families = {f.name: f for f in text_string_to_metric_families(text)}
    assert families["cloudpulse_memory_usage_percent"].samples[0].value == current["memory_percent"]


def test_settings_endpoint(client):
    body = client.get("/api/settings").json()
    assert body["thresholds"]["cpu_warning"] < body["thresholds"]["cpu_critical"]
    assert body["integrations"]["grafana_url"].startswith("http")


def test_update_thresholds(client):
    payload = {
        "cpu_warning": 60,
        "cpu_critical": 85,
        "memory_warning": 70,
        "memory_critical": 90,
        "disk_warning": 80,
        "disk_critical": 90,
        "sustain_samples": 4,
    }
    response = client.put("/api/settings/thresholds", json=payload)
    assert response.status_code == 200
    assert client.get("/api/settings").json()["thresholds"] == payload


def test_update_thresholds_rejects_inverted_values(client):
    payload = {
        "cpu_warning": 95,
        "cpu_critical": 85,
        "memory_warning": 70,
        "memory_critical": 90,
        "disk_warning": 80,
        "disk_critical": 90,
        "sustain_samples": 2,
    }
    assert client.put("/api/settings/thresholds", json=payload).status_code == 422


def test_cors_allows_dev_frontend(client):
    response = client.options(
        "/api/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_demo_endpoints_are_labelled(client):
    body = client.get("/demo/catalog/health").json()
    assert body["demo"] is True
    assert body["status"] == "ok"
