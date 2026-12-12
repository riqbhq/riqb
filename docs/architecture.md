# CloudPulse architecture

This document explains how the pieces of CloudPulse fit together and why they
are built the way they are.

## Components

| Component | Responsibility |
| --- | --- |
| **SystemCollector** (`backend/app/collectors/system.py`) | Samples the host with psutil (CPU overall and per core, memory, swap, disk, network rates, load average, process count). It keeps a bounded `deque` of snapshots for the history charts. Metrics a platform cannot provide, such as swap on Windows without performance counters, are reported as `null`, never as made-up zeros. |
| **ServiceMonitor** (`backend/app/monitoring/services.py`) | Runs one asyncio task per service. Each task issues an HTTP request with `httpx.AsyncClient`, measures latency, compares the status code with the expected codes and derives the service status. Every service keeps its own bounded check history. |
| **AlertEngine** (`backend/app/monitoring/alerts.py`) | Turns snapshots and service states into alerts. It manages the alert lifecycle (fire, escalate, resolve, acknowledge) and ingests Alertmanager webhooks. |
| **Telemetry** (`backend/app/telemetry.py`) | Owns a dedicated Prometheus `CollectorRegistry`. Each app instance gets its own, so tests never collide. |
| **CloudPulse** (`backend/app/core.py`) | Wires the above together, runs the sampling loop and computes the overall health state. |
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
  CloudPulse runs on its own, outside Docker Compose.
* **Prometheus rules** cover what needs a time-series database: long-window averages, `predict_linear`
  disk-fill forecasts, histogram percentiles and availability ratios. Alertmanager adds grouping, inhibition
  and routing. Routing back into CloudPulse keeps one alert center, and adding Slack or email receivers is
  only a configuration change.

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
  checked for colour-vision-deficiency separation and contrast against the dark card surface. Status colours
  are reserved for state and always come with an icon and a label.
