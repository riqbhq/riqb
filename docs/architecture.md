# RIQB architecture

This document explains how the pieces of RIQB fit together and why they
are built the way they are.

## Components

| Component | Responsibility |
| --- | --- |
| **SystemCollector** (`backend/app/collectors/system.py`) | Samples the host with psutil (CPU overall and per core, memory, swap, disk, network rates, load average, process count). It keeps a bounded `deque` of snapshots for the history charts. Metrics a platform cannot provide, such as swap on Windows without performance counters, are reported as `null`, never as made-up zeros. |
| **ServiceMonitor** (`backend/app/monitoring/services.py`) | Runs one asyncio task per service. Each task issues an HTTP request with `httpx.AsyncClient`, measures latency, compares the status code with the expected codes and derives the service status. Every service keeps its own bounded check history. |
| **AlertEngine** (`backend/app/monitoring/alerts.py`) | Turns snapshots and service states into alerts. It manages the alert lifecycle (fire, escalate, resolve, acknowledge) and ingests Alertmanager webhooks. |
| **Telemetry** (`backend/app/telemetry.py`) | Owns a dedicated Prometheus `CollectorRegistry`. Each app instance gets its own, so tests never collide. |
| **RiqbPlatform** (`backend/app/core.py`) | Wires the above together, runs the sampling loop and computes the overall health state. |
| **React dashboard** (`frontend/`) | Polls the REST API through a small `usePolling` hook, which pauses while the tab is hidden and keeps the last good data visible when a refresh fails. |

## Service status model

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> up: check OK and fast
    pending --> degraded: check OK but slow, or a first failure
    up --> degraded: slow response, or a failure below the threshold
    degraded --> up: check OK and fast
    degraded --> down: consecutive failures reach failure_threshold
    up --> down: failure_threshold is 1
    down --> up: check OK and fast
    down --> degraded: check OK but slow
```

The overall health on the overview page is the worst of the service statuses and active alerts:
`critical` (a service down or a critical alert), then `degraded`, then `pending` when nothing is wrong but
some services have not been checked yet, and `healthy` only once every service has answered.

## Alert lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant C as SystemCollector
    participant M as ServiceMonitor
    participant E as AlertEngine
    participant P as Prometheus
    participant A as Alertmanager
    participant UI as Dashboard

    C->>E: snapshot every 5 s
    E->>E: breach counted, fires after N samples
    M->>E: service state after every check
    E->>E: down → critical, slow twice in a row → warning
    UI->>E: GET /api/alerts (polling)
    P->>P: evaluate rules (10 m averages, p95, SLOs)
    P->>A: firing / resolved alerts
    A->>E: POST /api/alertmanager/webhook
    E-->>UI: alerts with source "alertmanager"
```

### Why two alerting paths?

* The **backend engine** reacts within seconds and needs no extra infrastructure, so alerts still work when
  RIQB runs on its own, outside Docker Compose.
* **Prometheus rules** cover what needs a time-series database: long-window averages, `predict_linear`
  disk-fill forecasts, histogram percentiles and availability ratios. Alertmanager adds grouping, inhibition
  and routing. Routing back into RIQB keeps one alert center, and adding Slack or email receivers is
  only a configuration change.

## Arabic and English interface

| Piece | Where | What it does |
| --- | --- | --- |
| `I18nProvider` | `frontend/src/i18n/I18nProvider.tsx` | Holds the language, sets `<html lang dir>`, remembers the choice in `localStorage` (`riqb.lang`) |
| `t()` | `frontend/src/i18n/context.ts` | gettext-style lookup: the English text is the message id, `{name}` placeholders in both languages |
| Dictionary | `frontend/src/i18n/ar.ts` | Every Arabic string, checked in CI by `npm run i18n:check` |
| API text | `frontend/src/i18n/server-text.ts` | Localises the formulaic English the API emits (alert titles, health reasons, check errors) |
| Formatting | `frontend/src/lib/format.ts` | Locale-aware times, Arabic duration units, and left-to-right isolates around values such as `20.4 GB` |

Choices worth knowing:

* **The API stays English.** Its messages also go to logs and Alertmanager, where a single language is easier to
  search. The dashboard localises them; anything it does not recognise is shown unchanged.
* **Logical CSS properties** (`ps-`, `ms-`, `start-`, `border-e`, `text-start`) lay out both directions from one
  set of classes; arrows are mirrored with `rtl:-scale-x-100`.
* **Charts stay left to right**, with a `dir="ltr"` wrapper, as in Grafana. Time reads the same way in both languages.
* **Latin digits and the Gregorian calendar** in Arabic (`ar-SA-u-ca-gregory-nu-latn`), so a figure on screen
  matches the same figure in Prometheus or a log line.
* An inline script in `index.html` applies the saved direction before React loads, so the layout never flips
  after the first paint.

## Request guards

The API has no user accounts, so `app/security.py` adds two ASGI middleware in front of every route
(see *Security model* in the README):

* `AllowedHostsMiddleware` answers only to loopback names and `RIQB_ALLOWED_HOSTS`, which defeats DNS
  rebinding. Compose adds `backend`, the name Prometheus scrapes.
* `SameOriginWritesMiddleware` rejects `POST`/`PUT`/`DELETE` from browsers on other sites (CSRF). It compares
  the `Origin` header with `RIQB_CORS_ORIGINS` and with the `Host` the request came in on, which is why nginx
  forwards `$http_host` (port included) rather than `$host`.

Docker Compose publishes every port on `RIQB_BIND_ADDRESS`, `127.0.0.1` by default.

## Design decisions

* **In-memory state.** History, alerts and runtime-added services live in memory with fixed bounds. That
  keeps the backend dependency-free and fast. Prometheus provides durable metric history. Persistent storage
  is the first item on the roadmap.
* **Hysteresis against noise.** System alerts need `sustain_samples` consecutive breaches, and latency alerts
  need two consecutive slow checks. Services need `failure_threshold` consecutive failures before they are
  marked down.
* **Relative URLs everywhere.** The frontend only calls `/api/...`. Vite proxies those calls in development
  and nginx proxies them in Docker, so there is no CORS setup and no build-time API URL.
* **Validated, colour-blind-safe palette.** Chart series colours (CPU blue, memory orange, disk teal) were
  checked for colour-vision-deficiency separation and contrast against the navy card surface. Status colours
  are reserved for state and always come with an icon and a label. The brand turquoise (`#38DFC5`) is used only
  for chrome (navigation, focus rings, primary buttons), never as a data series. See
  [brand/BRAND.md](brand/BRAND.md).
