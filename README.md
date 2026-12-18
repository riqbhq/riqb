<div align="center">

<img src="docs/brand/riqb-mark.svg" alt="RIQB logo" width="84">

# RIQB | رِقب

**Monitor. Detect. Protect.**

**Cloud infrastructure monitoring and website reliability, built in Riyadh: real host metrics, HTTP service health
checks, alerting and a Prometheus + Grafana + Alertmanager stack, all running locally with one command. The
dashboard speaks Arabic (right-to-left) and English.**

[العربية](README.ar.md) · [Website](https://sauddd717.github.io/riqb/) · [Brand guide](docs/brand/BRAND.md) · [Launch kit](docs/launch/LAUNCH.md)

[![CI](https://github.com/sauddd717/riqb/actions/workflows/ci.yml/badge.svg)](https://github.com/sauddd717/riqb/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.168-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)
![Prometheus](https://img.shields.io/badge/Prometheus-3.17-E6522C?logo=prometheus&logoColor=white)
![Grafana](https://img.shields.io/badge/Grafana-13.4-F46800?logo=grafana&logoColor=white)
![Docker](https://img.shields.io/badge/Docker_Compose-ready-2496ED?logo=docker&logoColor=white)
![Arabic RTL](https://img.shields.io/badge/UI-English_%7C_العربية-38DFC5)
![License](https://img.shields.io/badge/License-MIT-green)

![RIQB overview dashboard](docs/screenshots/overview.png)

</div>

## Introduction

RIQB (Arabic: رِقب, from the root ر-ق-ب, *to watch over*) is a self-hosted observability platform for small
fleets, startups and homelabs. It was previously published as **CloudPulse**; every feature of CloudPulse is
preserved, and the product now has its own identity and a complete Arabic interface.

A **FastAPI** backend samples the host it runs on with **psutil**, probes HTTP endpoints on a schedule,
evaluates alert rules and exposes everything twice: as a REST API for the **React** dashboard, and as
**Prometheus** metrics. Prometheus scrapes the backend and evaluates its own long-window rules.
**Alertmanager** routes those alerts back into RIQB. **Grafana** ships with a provisioned dashboard.
The whole stack starts with `docker compose up -d --build`, and every number on screen is measured, not simulated.

## Features

**Infrastructure overview**
- CPU, memory and disk utilisation, system uptime, network throughput and process count
- Monitored, healthy and unhealthy service counts
- Overall health state (`healthy` / `degraded` / `critical`) with the reasons behind it

**Live monitoring**
- Real measurements from psutil, sampled every 5 s (configurable) into a bounded in-memory history
- Auto-refreshing dashboard (5 s polling, paused while the tab is hidden) with "last updated" timestamps
- Historical CPU, memory, disk and network charts with 5 m / 15 m / 30 m / 1 h ranges and threshold lines
- Per-core CPU load, every mounted volume, and host facts
- Prometheus exposition endpoint at `/metrics` (`riqb_*` metrics)

**Service health monitoring**
- Asynchronous HTTP health checks, each service on its own configurable interval and timeout
- Response-time measurement, expected status codes, and a latency threshold that marks a service *degraded*
- Failure detection with a consecutive-failure threshold before a service is marked *down*
- Last check, last success, last failure, uptime %, average latency and a bounded per-service check history
- Services are defined in YAML (with `${ENV:-default}` expansion) or added and removed at runtime from the UI
- Four clearly labelled **demo endpoints** that exercise every state: healthy, slow, scheduled outage, flaky

**Alert management**
- CPU, memory and disk threshold alerts with *warning* and *critical* severities
- Sustained-breach detection (N consecutive samples) so short spikes do not page anyone
- Service downtime alerts (critical) and sustained latency alerts (warning)
- In-place escalation from warning to critical, automatic resolution, acknowledgement
- Active and resolved alerts, full alert history, start and resolve timestamps, mean time to resolve
- Prometheus alert rules for trends (10 m averages, 24 h disk fill prediction, p95 latency, availability SLOs), routed by Alertmanager to a RIQB webhook

**Arabic and English interface**
- Complete right-to-left Arabic interface, switchable at any time from the top bar and remembered per browser
- IBM Plex Sans Arabic and Inter, self-hosted: the dashboard makes no third-party font requests
- Latin digits and the Gregorian calendar in both languages, so figures match logs, Grafana and Prometheus
- Alert titles, health reasons and check errors from the API are localised in the dashboard
- Time-series charts keep a left-to-right time axis, as Grafana does

**Grafana integration**
- Provisioned Prometheus data source and a 16-panel *RIQB — Infrastructure Overview* dashboard (in three sections)
- CPU, memory, disk and network panels, a service availability timeline, response time, p95 latency, failure ratio, active alerts and scrape target health

## Screenshots

| Overview | Infrastructure metrics |
| --- | --- |
| ![Overview](docs/screenshots/overview.png) | ![Infrastructure](docs/screenshots/infrastructure.png) |
| **Service monitoring** | **Service detail drawer** |
| ![Services](docs/screenshots/services.png) | ![Service detail](docs/screenshots/service-detail.png) |
| **Alert center** | **Settings** |
| ![Alerts](docs/screenshots/alerts.png) | ![Settings](docs/screenshots/settings.png) |
| **Overview in Arabic (right-to-left)** | **Services in Arabic** |
| ![Overview in Arabic](docs/screenshots/ar/overview.png) | ![Services in Arabic](docs/screenshots/ar/services.png) |

All screenshots are of the running application with real measurements from the development machine.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Backend | Python 3.12, FastAPI, Pydantic v2, pydantic-settings, psutil, prometheus-client, httpx (async), PyYAML, Uvicorn |
| Frontend | React 19, TypeScript 6, Vite 8, Tailwind CSS 4, Recharts 3, Lucide icons, React Router 7, self-hosted Inter and IBM Plex Sans Arabic |
| Observability | Prometheus 3.17, Alertmanager 0.35, Grafana 13.4 |
| Infrastructure | Docker (multi-stage builds, non-root backend), Docker Compose, nginx |
| Quality and CI | Pytest (92 tests), Ruff, ESLint 10 + typescript-eslint, `tsc`, GitHub Actions, promtool, amtool |

## Architecture

```mermaid
flowchart LR
    user([Browser])

    subgraph compose["Docker Compose · network: riqb"]
        direction LR
        fe["<b>frontend</b><br/>nginx + React SPA<br/>:8080"]

        subgraph be["<b>backend</b> · FastAPI :8000"]
            direction TB
            api["REST API<br/>/api/*"]
            collector["System collector<br/>psutil · every 5 s"]
            monitor["Service monitor<br/>async HTTP checks"]
            engine["Alert engine<br/>thresholds · lifecycle"]
            exporter["Prometheus exporter<br/>/metrics"]
            demo["Demo endpoints<br/>/demo/*"]
            collector --> engine
            monitor --> engine
            collector --> exporter
            monitor --> exporter
            engine --> exporter
            engine --> api
            collector --> api
            monitor --> api
        end

        prom["<b>Prometheus</b> :9090<br/>scrape · TSDB · alert rules"]
        am["<b>Alertmanager</b> :9093<br/>grouping · routing"]
        graf["<b>Grafana</b> :3000<br/>provisioned dashboard"]
    end

    targets[("Monitored HTTP<br/>endpoints")]

    user -->|":8080"| fe
    user -->|":3000"| graf
    fe -->|"/api proxy"| api
    monitor -->|"health checks"| targets
    monitor -->|"health checks"| demo
    prom -->|"scrape /metrics"| exporter
    prom -->|"firing alerts"| am
    am -->|"webhook"| api
    graf -->|"PromQL"| prom
```

**How an alert travels.** The backend evaluates instant conditions itself: a threshold breached for 3 samples,
or a service failing its checks. It shows those alerts in the dashboard immediately. Prometheus evaluates the
conditions that need history, such as a 10-minute average, a disk-fill prediction or a p95 latency. Alertmanager
groups those alerts and POSTs them to `/api/alertmanager/webhook`, where they are tracked in the same alert
center with `source: alertmanager`. A more detailed walkthrough is in [docs/architecture.md](docs/architecture.md).

## Project structure

```text
riqb/
├── backend/                     FastAPI service
│   ├── app/
│   │   ├── api/                 REST routes and demo endpoints
│   │   ├── collectors/          psutil system collector
│   │   ├── monitoring/          service monitor and alert engine
│   │   ├── config.py            environment-driven settings
│   │   ├── core.py              runtime wiring (RiqbPlatform class)
│   │   ├── models.py            Pydantic schemas
│   │   ├── telemetry.py         Prometheus metrics
│   │   └── main.py              application factory
│   ├── config/services.yaml     services monitored in local development
│   ├── tests/                   pytest suite (API, metrics, services, alerts, infra)
│   └── Dockerfile
├── frontend/                    React + TypeScript dashboard
│   ├── src/
│   │   ├── components/          layout, UI primitives, charts
│   │   ├── context/             shared live data (overview, settings)
│   │   ├── hooks/               polling hook
│   │   ├── i18n/                Arabic dictionary, RTL provider, API text localisation
│   │   ├── lib/                 typed API client, formatting, status helpers
│   │   └── pages/               Overview, Infrastructure, Services, Alerts, Settings
│   ├── nginx.conf
│   └── Dockerfile
├── infra/
│   ├── prometheus/              prometheus.yml and alert rules
│   ├── alertmanager/            alertmanager.yml (webhook to RIQB)
│   ├── grafana/                 provisioning, dashboard JSON and its generator
│   └── riqb/                    services monitored inside Docker Compose
├── docs/
│   ├── architecture.md          how the pieces fit together
│   ├── brand/                   logo, app icon, LinkedIn banner, social card, brand guide
│   ├── launch/                  launch checklist and LinkedIn copy (Arabic and English)
│   └── screenshots/             English and Arabic (ar/) screenshots
├── site/                        static bilingual landing page (Cloudflare Pages ready)
├── .github/workflows/ci.yml     CI pipeline
├── docker-compose.yml
└── .env.example
```

## Quick start with Docker

Requirements: Docker Engine 24+ with Compose v2.24 or newer.

```bash
git clone https://github.com/sauddd717/riqb.git
cd riqb

# Optional: customise ports, thresholds and the Grafana admin password
cp .env.example .env

docker compose up -d --build
docker compose ps        # wait until every service reports "healthy"
```

| Service | URL | Notes |
| --- | --- | --- |
| RIQB dashboard | http://localhost:8080 | React UI served by nginx |
| RIQB API | http://localhost:8000/api/health | Interactive docs at http://localhost:8000/docs |
| Prometheus metrics | http://localhost:8000/metrics | Scraped by Prometheus every 5 s |
| Prometheus | http://localhost:9090 | Targets, rules and alerts |
| Alertmanager | http://localhost:9093 | Routes alerts to the RIQB webhook |
| Grafana | http://localhost:3000 | Anonymous read-only access; admin login from `.env` (default `admin`/`admin`, change on first login) |

Stop the stack with `docker compose down`. Add `-v` to also delete the Prometheus, Grafana and
Alertmanager volumes.

> Inside a container psutil reports what the container can see: CPU, memory and uptime come from the host
> kernel, while disk usage refers to the container's root filesystem. Run the backend directly on a machine
> (see below) to monitor that machine.

## Security model

RIQB has no user accounts yet (see [Future improvements](#future-improvements)). It is built to run on the
machine it monitors or on a trusted private network, and it defends itself accordingly:

- **Loopback only by default.** Compose publishes every port (dashboard, API, Prometheus, Alertmanager and
  Grafana) on `127.0.0.1`, so other machines on your network cannot reach them.
- **No cross-site writes.** The API rejects `POST`, `PUT` and `DELETE` requests whose `Origin` header names
  another website, so a page open in your browser cannot add, delete or re-check services or change
  thresholds. The dashboard itself, the origins in `RIQB_CORS_ORIGINS`, and clients that send no `Origin`
  (curl, scripts, Prometheus, Alertmanager) are not affected.
- **Known host names only.** The API answers only to `localhost`, `127.0.0.1`, `[::1]` and the names in
  `RIQB_ALLOWED_HOSTS`. Requests with any other `Host` header get `400`, which blocks DNS-rebinding attacks.
- **No secrets in service URLs.** A service URL that contains a user name or password is rejected (`422`),
  because the API, the dashboard and the logs would show it. Monitor an endpoint that needs no credentials.
- **Security headers.** nginx sends `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy` on every
  page, and the backend keeps health-check URLs out of its routine logs.

To open RIQB to other machines, put it behind a firewall or a reverse proxy that asks for a login, then set
in `.env`:

```bash
RIQB_BIND_ADDRESS=0.0.0.0                       # or the IP of one network interface
RIQB_ALLOWED_HOSTS=192.168.1.20,monitor.lan     # the names you will type in the browser
```

Grafana has its own login, and anonymous visitors can only view dashboards (`GRAFANA_ANONYMOUS_ENABLED=false`
turns that off). Prometheus and Alertmanager have no login at all: keep them on loopback or behind the proxy.

## Local development

Requirements: Python 3.12+ and Node.js 20.19+ (22 LTS recommended).

**Backend**

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

**Frontend** (in a second terminal)

```bash
cd frontend
npm install
npm run dev                         # http://localhost:5173, proxies /api to :8000
```

### Configuration

Every backend setting is an environment variable with the `RIQB_` prefix. You can also put them in
`backend/.env`. The most useful ones:

| Variable | Default | Description |
| --- | --- | --- |
| `RIQB_SAMPLE_INTERVAL_SECONDS` | `5` | System metric sampling interval |
| `RIQB_HISTORY_SIZE` | `720` | Samples kept in memory (720 × 5 s = 1 h) |
| `RIQB_SERVICES_FILE` | `config/services.yaml` | YAML file of monitored services |
| `RIQB_CPU_WARNING_THRESHOLD` / `_CRITICAL_` | `75` / `90` | CPU alert thresholds (%) |
| `RIQB_MEMORY_WARNING_THRESHOLD` / `_CRITICAL_` | `80` / `92` | Memory alert thresholds (%) |
| `RIQB_DISK_WARNING_THRESHOLD` / `_CRITICAL_` | `85` / `95` | Disk alert thresholds (%) |
| `RIQB_ALERT_SUSTAIN_SAMPLES` | `3` | Consecutive breaching samples before an alert fires |
| `RIQB_DISK_PATH` | drive or `/` of the working directory | Volume used for the headline disk figure |
| `RIQB_GRAFANA_URL` / `_PROMETHEUS_URL` / `_ALERTMANAGER_URL` | `http://localhost:…` | Links shown in the UI |
| `RIQB_CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Other web origins allowed to call the API from a browser, writes included |
| `RIQB_ALLOWED_HOSTS` | empty | Host names the API answers to besides `localhost`, `127.0.0.1` and `[::1]` ([Security model](#security-model)) |

Docker Compose adds `RIQB_BIND_ADDRESS` (default `127.0.0.1`), the interface its published ports listen on.

A service definition looks like this:

```yaml
services:
  - id: payments-api
    name: Payments API
    url: ${PAYMENTS_URL:-https://payments.internal}/health
    interval_seconds: 15
    timeout_seconds: 5
    expected_status: [200, 204]
    latency_threshold_ms: 800     # slower than this marks the service degraded
    failure_threshold: 2          # consecutive failures before it is marked down
    group: payments
```

## API documentation

Interactive OpenAPI docs are served at `/docs` and the schema at `/openapi.json`.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness probe of the API |
| `GET` | `/metrics` | Prometheus exposition format |
| `GET` | `/api/overview` | Health state, headline metrics, service and alert counts |
| `GET` | `/api/metrics/current` | Latest host snapshot (CPU per core, memory, disk, network, processes) |
| `GET` | `/api/metrics/history?window=900` | Samples within the look-back window (30–86 400 s) |
| `GET` | `/api/system` | Hostname, OS, architecture, cores, boot time, uptime |
| `GET` | `/api/system/disks` | Every mounted partition with utilisation |
| `GET` | `/api/services?history_limit=30` | All services with state and their recent checks |
| `POST` | `/api/services` | Register a service (`409` if the id exists) |
| `GET` | `/api/services/{id}` | Service state with full check history |
| `GET` | `/api/services/{id}/history` | Check history only |
| `POST` | `/api/services/{id}/check` | Run a health check now |
| `DELETE` | `/api/services/{id}` | Stop monitoring a service (resolves its alerts) |
| `GET` | `/api/alerts?status=active` | Alerts, newest first (`active`, `resolved` or all) |
| `GET` | `/api/alerts/summary` | Active counts by severity and resolved in the last 24 h |
| `POST` | `/api/alerts/{id}/acknowledge` | Acknowledge an alert |
| `POST` | `/api/alertmanager/webhook` | Alertmanager webhook receiver |
| `GET` | `/api/settings` | Runtime settings, thresholds and integration URLs |
| `PUT` | `/api/settings/thresholds` | Update alert thresholds (validated: warning < critical) |
| `GET` | `/demo/{catalog,checkout,search,recommendations}/health` | Demo endpoints (labelled `"demo": true`) |

Example:

```bash
curl -s http://localhost:8000/api/overview
```

```json
{
  "health": "degraded",
  "health_reasons": ["1 warning alert active"],
  "cpu_percent": 16.0,
  "memory_percent": 83.7,
  "disk_percent": 71.6,
  "uptime_seconds": 11651.2,
  "services": { "total": 5, "up": 5, "degraded": 0, "down": 0, "pending": 0 },
  "alerts": { "active": 1, "critical": 0, "warning": 1, "info": 0, "resolved_last_24h": 4 }
}
```

### Exported Prometheus metrics

| Metric | Type | Labels |
| --- | --- | --- |
| `riqb_cpu_usage_percent` | gauge | |
| `riqb_cpu_core_usage_percent` | gauge | `core` |
| `riqb_memory_usage_percent`, `_used_bytes`, `_total_bytes` | gauge | |
| `riqb_disk_usage_percent`, `_used_bytes`, `_total_bytes` | gauge | |
| `riqb_network_receive_bytes_per_second`, `_transmit_…` | gauge | |
| `riqb_system_uptime_seconds`, `riqb_process_count` | gauge | |
| `riqb_service_up`, `riqb_service_degraded` | gauge | `service`, `group` |
| `riqb_service_response_time_seconds` | gauge | `service`, `group` |
| `riqb_service_check_duration_seconds` | histogram | `service` |
| `riqb_service_checks_total` | counter | `service`, `result` |
| `riqb_active_alerts` | gauge | `severity` |
| `riqb_alerts_fired_total` | counter | `rule`, `severity` |

## Testing

```bash
# Backend: lint, format check, 92 tests
cd backend
ruff check . && ruff format --check .
pytest -v

# Frontend: lint, type check, production build
cd frontend
npm run lint
npm run typecheck
npm run i18n:check                  # every interface string has an Arabic translation
npm run build

# Infrastructure (Docker required)
docker compose config --quiet
docker run --rm -v "$PWD/infra/prometheus:/etc/prometheus:ro" --entrypoint promtool \
  prom/prometheus:v3.17.0 check config /etc/prometheus/prometheus.yml
docker run --rm -v "$PWD/infra/alertmanager:/etc/alertmanager:ro" --entrypoint amtool \
  prom/alertmanager:v0.35.1 check-config /etc/alertmanager/alertmanager.yml
```

The backend suite covers:

- **API and health endpoints**: response shapes, validation errors, CORS, OpenAPI coverage
- **Security**: cross-site writes rejected, host allow-list (DNS rebinding), credential-free service URLs,
  services added while the scheduler runs
- **Metrics**: values are real (memory total and core count match psutil), and `/metrics` agrees with the REST API
- **Service monitoring**: up, degraded, down and recovery transitions, timeouts, connection errors, expected
  status codes, bounded history, the scheduler, YAML loading with environment expansion
- **Alert logic**: sustained breaches, spike suppression, escalation, resolution, acknowledgement, service
  downtime and latency alerts, the Alertmanager webhook
- **Infrastructure**: every Compose service has a health check, restart policy and internal network; ports
  are published on loopback; volumes persist data; no inline secrets; and every `riqb_*` metric used by a Prometheus rule or Grafana panel
  is actually exported by the backend

### Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push and pull request using
GitHub-hosted runners only:

1. **Backend**: Ruff lint, Ruff format check, pytest
2. **Frontend**: ESLint, TypeScript, Arabic translation coverage, production build
3. **Infrastructure**: `docker compose config`, `promtool check config` (including rules), `amtool check-config`
4. **Integration**: `docker compose up --build --wait`, then checks that the UI and API respond with their
   security headers and guards, Prometheus scrapes RIQB and loaded its rules, Grafana provisioned the
   dashboard, and Alertmanager is ready

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) checks that every file the landing page references
exists, then deploys `site/` to GitHub Pages.

## Upgrading from CloudPulse

The rebrand renames every identifier, so an existing CloudPulse deployment needs three changes:

| What | Before | After |
| --- | --- | --- |
| Environment variables | `CLOUDPULSE_*` (for example `CLOUDPULSE_UI_PORT`) | `RIQB_*` (for example `RIQB_UI_PORT`) |
| Prometheus metrics | `cloudpulse_*` | `riqb_*` |
| Compose project, network and images | `cloudpulse`, `cloudpulse/backend:local` | `riqb`, `riqb/backend:local` |

Rename the keys in your `.env`, then recreate the stack. Prometheus history stored under the old metric names
stays in its volume but is not shown on the new Grafana dashboard (`riqb-overview`). Custom alert rules or
dashboards that query `cloudpulse_*` must be updated to `riqb_*`.

```bash
docker compose -p cloudpulse down          # stop the old project (add -v to drop its volumes)
sed -i 's/^CLOUDPULSE_/RIQB_/' .env
docker compose up -d --build --wait
```

On Windows PowerShell, rename the keys with
`(Get-Content .env) -replace '^CLOUDPULSE_','RIQB_' | Set-Content -Encoding utf8 .env`.

RIQB also publishes its ports on `127.0.0.1` only. If you reached CloudPulse from other machines, read
[Security model](#security-model) and set `RIQB_BIND_ADDRESS` and `RIQB_ALLOWED_HOSTS`.

## Landing page

**Live at https://sauddd717.github.io/riqb/**

[`site/`](site/) is a static, dependency-free bilingual landing page (Arabic by default, English on request)
with self-hosted fonts and no third-party requests.
[`.github/workflows/pages.yml`](.github/workflows/pages.yml) publishes it to GitHub Pages whenever a change
under `site/` reaches `main`. See [site/README.md](site/README.md).

## Future improvements

- Persist alert history and service definitions (PostgreSQL or SQLite) and keep longer metric history
- Multi-host monitoring with lightweight agents that push to a central RIQB instance
- Authentication and role-based access (OIDC) for the dashboard and write endpoints
- Notification channels: Slack, email, PagerDuty and Microsoft Teams receivers in Alertmanager
- TCP, DNS, TLS-certificate-expiry and keyword checks alongside HTTP
- Server-sent events or WebSockets instead of polling
- Kubernetes deployment with a Helm chart and kube-state-metrics integration
- Public status page per service group
- Notification channels popular in the region (Telegram, WhatsApp Business) through Alertmanager receivers

## GitHub topics

`monitoring` `observability` `devops` `cloud-engineering` `sre` `prometheus` `grafana` `alertmanager`
`fastapi` `python` `react` `typescript` `tailwindcss` `docker` `docker-compose` `github-actions`
`infrastructure-monitoring` `arabic` `rtl` `saudi-arabia`

## Name and trademark

RIQB / رِقب is a working product name that has not been cleared as a trade name or trademark. An earlier
search reported a Saudi online store selling monitoring equipment under the similar name رُقب (RUQB); that
report is unconfirmed. A preliminary WIPO trademark and domain search found no conflict, but the name must still
be cleared with the Saudi Business Center and SAIP before any commercial registration, domain purchase or paid
launch. See [docs/brand/BRAND.md](docs/brand/BRAND.md#name-clearance).

## License

Released under the [MIT License](LICENSE).
