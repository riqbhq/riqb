"""FastAPI application entrypoint.

Run locally with::

    uvicorn app.main:app --reload
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.api import demo, routes
from app.config import Settings, get_settings
from app.core import RiqbPlatform
from app.security import AllowedHostsMiddleware, SameOriginWritesMiddleware

DESCRIPTION = """
RIQB collects real host metrics with **psutil**, runs HTTP health checks
against your services, evaluates alert rules and exposes everything as a REST
API and as Prometheus metrics at `/metrics`.
"""


def create_app(settings: Settings | None = None, platform: RiqbPlatform | None = None) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(
        level=settings.log_level.upper(),
        format="%(asctime)s %(levelname)-8s %(name)s: %(message)s",
    )
    # httpx logs every health-check request at INFO, full URL included (query
    # strings can carry tokens). Keep routine probes out of the logs.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    riqb = platform or RiqbPlatform(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        await riqb.start(run_service_monitor=settings.enable_service_monitor)
        try:
            yield
        finally:
            await riqb.stop()

    app = FastAPI(
        title="RIQB API",
        version=__version__,
        description=DESCRIPTION,
        lifespan=lifespan,
        openapi_tags=[
            {"name": "Health", "description": "Liveness and Prometheus metrics"},
            {"name": "Overview", "description": "Infrastructure health summary"},
            {"name": "Metrics", "description": "Real host metrics collected with psutil"},
            {"name": "Services", "description": "HTTP service health monitoring"},
            {"name": "Alerts", "description": "Alert lifecycle and Alertmanager webhook"},
            {"name": "Settings", "description": "Runtime configuration"},
            {
                "name": "Demo endpoints",
                "description": "Sample services for demonstrations. Not real workloads.",
            },
        ],
    )
    app.state.riqb = riqb
    # Starlette runs the last middleware added first: host check, then CORS,
    # then the cross-site write guard (see app/security.py).
    app.add_middleware(SameOriginWritesMiddleware, allowed_origins=settings.cors_origin_list)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Content-Type"],
    )
    app.add_middleware(AllowedHostsMiddleware, allowed_hosts=settings.allowed_host_list)
    app.include_router(routes.router)
    app.include_router(routes.metrics_router)
    app.include_router(demo.router)
    return app


app = create_app()
