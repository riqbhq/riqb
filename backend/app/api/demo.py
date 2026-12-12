"""Demo endpoints.

These endpoints exist only so a fresh CloudPulse install has something
interesting to monitor. They are clearly labelled as demos in the API docs,
in their responses and in the dashboard. Their behaviour is deterministic in
shape, so every failure mode of the service monitor can be observed:

* ``catalog``          — always healthy and fast
* ``checkout``         — healthy but with variable latency (sometimes slow)
* ``search``           — scheduled outage: unavailable for 60 s every 6 minutes
* ``recommendations``  — intermittently returns HTTP 500 (~12% of requests)
"""

from __future__ import annotations

import asyncio
import random
import time

from fastapi import APIRouter
from fastapi.responses import JSONResponse

router = APIRouter(prefix="/demo", tags=["Demo endpoints"])

SEARCH_OUTAGE_PERIOD_SECONDS = 360
SEARCH_OUTAGE_DURATION_SECONDS = 60


def _body(service: str, status: str, **extra: object) -> dict[str, object]:
    return {"service": service, "status": status, "demo": True, **extra}


def search_in_outage(now: float | None = None) -> bool:
    now = time.time() if now is None else now
    return (now % SEARCH_OUTAGE_PERIOD_SECONDS) < SEARCH_OUTAGE_DURATION_SECONDS


@router.get("/catalog/health")
async def catalog_health() -> dict[str, object]:
    await asyncio.sleep(random.uniform(0.01, 0.05))
    return _body("catalog", "ok")


@router.get("/checkout/health")
async def checkout_health() -> dict[str, object]:
    # Mostly quick, with a long tail that crosses the 600 ms latency threshold.
    delay = random.uniform(0.12, 0.35) if random.random() < 0.75 else random.uniform(0.6, 0.95)
    await asyncio.sleep(delay)
    return _body("checkout", "ok", simulated_latency_ms=round(delay * 1000))


@router.get("/search/health")
async def search_health() -> JSONResponse:
    await asyncio.sleep(random.uniform(0.02, 0.08))
    if search_in_outage():
        return JSONResponse(
            _body("search", "unavailable", reason="scheduled demo outage"), status_code=503
        )
    return JSONResponse(_body("search", "ok"))


@router.get("/recommendations/health")
async def recommendations_health() -> JSONResponse:
    await asyncio.sleep(random.uniform(0.04, 0.2))
    if random.random() < 0.12:
        return JSONResponse(
            _body("recommendations", "error", reason="random demo failure"), status_code=500
        )
    return JSONResponse(_body("recommendations", "ok"))
