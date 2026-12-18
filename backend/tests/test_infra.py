"""Static validation of the monitoring stack configuration.

These tests catch integration drift: a Prometheus rule or Grafana panel that
queries a metric the backend no longer exports, a Compose service without a
health check, an Alertmanager webhook pointing at a route that does not exist.
CI additionally runs promtool, amtool and ``docker compose config``.
"""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from pathlib import Path

import pytest
import yaml
from prometheus_client import generate_latest

from app.main import create_app
from app.models import ServiceStatus, SystemSnapshot
from app.monitoring.services import load_service_definitions
from app.telemetry import Telemetry

ROOT = Path(__file__).resolve().parents[2]
INFRA = ROOT / "infra"

pytestmark = pytest.mark.skipif(not INFRA.exists(), reason="infra/ not available")

METRIC_RE = re.compile(r"\briqb_[a-z0-9_]+")


def load_yaml(path: Path):
    return yaml.safe_load(path.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def exported_metric_names() -> set[str]:
    telemetry = Telemetry()
    telemetry.record_snapshot(
        SystemSnapshot(
            timestamp=datetime.now(UTC),
            cpu_percent=1,
            cpu_per_core=[1],
            memory_percent=1,
            memory_used_bytes=1,
            memory_total_bytes=1,
            memory_available_bytes=1,
            swap_percent=1,
            disk_percent=1,
            disk_used_bytes=1,
            disk_total_bytes=1,
            network_sent_bytes_per_sec=1,
            network_recv_bytes_per_sec=1,
            load_average=[1, 1, 1],
            process_count=1,
        ),
        uptime_seconds=1,
    )
    telemetry.record_check("svc", "grp", ServiceStatus.UP, True, 12.0)
    telemetry.alerts_fired.labels(rule="r", severity="warning").inc()
    text = generate_latest(telemetry.registry).decode()
    return {
        line.split("{")[0].split(" ")[0] for line in text.splitlines() if line.startswith("riqb_")
    }


def all_rules() -> list[dict]:
    rules = []
    for path in sorted((INFRA / "prometheus" / "rules").glob("*.yml")):
        for group in load_yaml(path)["groups"]:
            rules.extend(group["rules"])
    return rules


def dashboard() -> dict:
    return json.loads(
        (INFRA / "grafana" / "dashboards" / "riqb-overview.json").read_text(encoding="utf-8")
    )


# --------------------------------------------------------------------------- #
# Docker Compose
# --------------------------------------------------------------------------- #


def test_compose_services_are_production_ready():
    compose = load_yaml(ROOT / "docker-compose.yml")
    services = compose["services"]
    assert set(services) == {"backend", "frontend", "prometheus", "grafana", "alertmanager"}
    for name, svc in services.items():
        assert "healthcheck" in svc, f"{name} has no healthcheck"
        assert svc.get("restart") == "unless-stopped", f"{name} has no restart policy"
        assert svc.get("networks") == ["riqb"], f"{name} not on the internal network"
        for dep in svc.get("depends_on", {}):
            assert dep in services, f"{name} depends on unknown service {dep}"


def test_compose_persists_monitoring_data():
    compose = load_yaml(ROOT / "docker-compose.yml")
    declared = set(compose["volumes"])
    assert {"prometheus-data", "grafana-data", "alertmanager-data"} <= declared
    for name, svc in compose["services"].items():
        for volume in svc.get("volumes", []):
            source = volume.split(":")[0]
            if source.startswith("./"):
                assert (ROOT / source).exists(), f"{name} mounts missing path {source}"
            else:
                assert source in declared, f"{name} uses undeclared volume {source}"


def test_compose_publishes_ports_on_loopback_by_default():
    # Nothing in the stack asks for a login, so no port may listen on every
    # interface unless the operator opts in through RIQB_BIND_ADDRESS.
    compose = load_yaml(ROOT / "docker-compose.yml")
    for name, svc in compose["services"].items():
        for port in svc.get("ports", []):
            assert port.startswith("${RIQB_BIND_ADDRESS:-127.0.0.1}:"), (
                f"{name} publishes {port} on all interfaces"
            )
    backend_env = compose["services"]["backend"]["environment"]
    assert backend_env["RIQB_ALLOWED_HOSTS"].split(",")[0] == "backend", (
        "Prometheus scrapes the API as 'backend', which must stay allowed"
    )


def test_compose_has_no_hardcoded_secrets():
    compose = load_yaml(ROOT / "docker-compose.yml")
    for name, svc in compose["services"].items():
        for key in svc.get("environment", {}):
            assert not re.search(r"PASSWORD|SECRET|TOKEN|API_KEY", key), (
                f"{name} sets {key} inline; secrets belong in .env"
            )


def test_env_example_covers_compose_variables():
    compose_text = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    used = set(re.findall(r"\$\{([A-Z0-9_]+)(?::-[^}]*)?\}", compose_text))
    example = (ROOT / ".env.example").read_text(encoding="utf-8")
    defined = set(re.findall(r"^([A-Z0-9_]+)=", example, flags=re.M))
    assert used <= defined, f"undocumented variables: {sorted(used - defined)}"


def test_docker_services_file_is_valid():
    services = load_service_definitions(INFRA / "riqb" / "services.docker.yaml")
    ids = {s.id for s in services}
    assert {"prometheus", "grafana", "alertmanager", "riqb-api"} <= ids


# --------------------------------------------------------------------------- #
# Prometheus & Alertmanager
# --------------------------------------------------------------------------- #


def test_prometheus_scrapes_riqb_and_alertmanager():
    config = load_yaml(INFRA / "prometheus" / "prometheus.yml")
    jobs = {job["job_name"]: job for job in config["scrape_configs"]}
    assert jobs["riqb"]["metrics_path"] == "/metrics"
    assert jobs["riqb"]["static_configs"][0]["targets"] == ["backend:8000"]
    targets = config["alerting"]["alertmanagers"][0]["static_configs"][0]["targets"]
    assert targets == ["alertmanager:9093"]
    assert config["rule_files"] == ["/etc/prometheus/rules/*.yml"]


def test_alert_rules_are_well_formed():
    rules = all_rules()
    assert len(rules) >= 5
    names = [r["alert"] for r in rules]
    assert len(names) == len(set(names)), "duplicate alert names"
    for rule in rules:
        assert rule["expr"].strip()
        assert rule["labels"]["severity"] in {"info", "warning", "critical"}
        assert rule["annotations"]["summary"]
        assert re.fullmatch(r"\d+[smh]", rule.get("for", "0s"))


def test_alert_rules_only_use_exported_metrics(exported_metric_names):
    for rule in all_rules():
        for metric in METRIC_RE.findall(rule["expr"]):
            assert metric in exported_metric_names, f"{rule['alert']} uses unknown {metric}"


def test_alertmanager_routes_to_riqb_webhook():
    config = load_yaml(INFRA / "alertmanager" / "alertmanager.yml")
    receivers = {r["name"]: r for r in config["receivers"]}
    assert config["route"]["receiver"] in receivers
    hook = receivers[config["route"]["receiver"]]["webhook_configs"][0]
    assert hook["send_resolved"] is True
    path = hook["url"].removeprefix("http://backend:8000")
    assert path in create_app().openapi()["paths"]


# --------------------------------------------------------------------------- #
# Grafana
# --------------------------------------------------------------------------- #


def test_grafana_datasource_matches_dashboard():
    datasource = load_yaml(INFRA / "grafana" / "provisioning" / "datasources" / "prometheus.yml")
    uid = datasource["datasources"][0]["uid"]
    for panel in dashboard()["panels"]:
        if panel["type"] == "row":
            continue
        assert panel["datasource"]["uid"] == uid
        for target in panel["targets"]:
            assert target["datasource"]["uid"] == uid


def test_grafana_dashboard_layout_and_queries(exported_metric_names):
    board = dashboard()
    assert board["uid"] == "riqb-overview"
    ids = [p["id"] for p in board["panels"]]
    assert len(ids) == len(set(ids)), "duplicate panel ids"
    types = {p["type"] for p in board["panels"]}
    assert {"gauge", "stat", "timeseries", "state-timeline"} <= types
    for panel in board["panels"]:
        pos = panel["gridPos"]
        assert pos["x"] + pos["w"] <= 24, f"panel {panel['title']} overflows the grid"
        for target in panel.get("targets", []):
            for metric in METRIC_RE.findall(target["expr"]):
                assert metric in exported_metric_names, f"{panel['title']} uses unknown {metric}"


def test_grafana_dashboard_provider_points_at_mounted_path():
    provider = load_yaml(INFRA / "grafana" / "provisioning" / "dashboards" / "riqb.yml")
    compose = load_yaml(ROOT / "docker-compose.yml")
    mounts = compose["services"]["grafana"]["volumes"]
    assert "./infra/grafana/dashboards:/var/lib/grafana/dashboards:ro" in mounts
    assert provider["providers"][0]["options"]["path"] == "/var/lib/grafana/dashboards"
