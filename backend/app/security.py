"""Request guards for an API without user accounts.

RIQB is meant to run on the machine it monitors, or on a private network. It
has no login, so two classic browser attacks matter even on localhost:

* **Cross-site request forgery**: any web page open in the operator's
  browser could send ``POST``/``PUT``/``DELETE`` requests to the API.
  :class:`SameOriginWritesMiddleware` rejects writes whose ``Origin`` header
  names another site.
* **DNS rebinding**: a hostile domain can re-point its DNS at 127.0.0.1 and
  then read the API as if it were same-origin. :class:`AllowedHostsMiddleware`
  only answers to the host names in ``RIQB_ALLOWED_HOSTS``.

Both are plain ASGI middleware, so they add no work to streaming responses.
"""

from __future__ import annotations

from collections.abc import Iterable
from urllib.parse import urlsplit

from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})

CROSS_ORIGIN_DETAIL = "Cross-origin write requests are not allowed"
HOST_DETAIL = "This host name is not allowed. Add it to RIQB_ALLOWED_HOSTS."


def hostname(host_header: str) -> str:
    """Return the host part of a ``Host`` header, without the port.

    IPv6 literals keep their brackets (``[::1]``), as they are written in URLs.
    """
    value = host_header.strip().lower()
    if value.startswith("["):
        end = value.find("]")
        return value[: end + 1] if end != -1 else value
    return value.split(":", 1)[0]


class AllowedHostsMiddleware:
    """Answer only to known host names. ``*`` allows any; ``*.example.com`` a domain."""

    def __init__(self, app: ASGIApp, allowed_hosts: Iterable[str]) -> None:
        self.app = app
        hosts = [h.strip().lower() for h in allowed_hosts if h.strip()]
        self.allow_any = "*" in hosts
        self.exact = frozenset(h for h in hosts if not h.startswith("*."))
        self.suffixes = tuple(h[1:] for h in hosts if h.startswith("*."))

    def is_allowed(self, host_header: str) -> bool:
        if self.allow_any:
            return True
        host = hostname(host_header)
        return host in self.exact or bool(self.suffixes and host.endswith(self.suffixes))

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and not self.is_allowed(Headers(scope=scope).get("host", "")):
            await JSONResponse({"detail": HOST_DETAIL}, status_code=400)(scope, receive, send)
            return
        await self.app(scope, receive, send)


class SameOriginWritesMiddleware:
    """Reject state-changing browser requests that come from another site.

    Browsers attach an ``Origin`` header to every cross-origin ``POST``,
    ``PUT`` and ``DELETE``. A write is accepted when that origin is in
    ``RIQB_CORS_ORIGINS`` or is the origin the API is served on (its host
    and port match the ``Host`` header). Requests without an ``Origin``
    header come from curl, scripts, Prometheus or Alertmanager rather than a
    web page, and are let through.
    """

    def __init__(self, app: ASGIApp, allowed_origins: Iterable[str]) -> None:
        self.app = app
        self.allowed_origins = frozenset(o.strip().rstrip("/").lower() for o in allowed_origins)

    def is_allowed(self, origin: str, host_header: str) -> bool:
        origin = origin.strip().rstrip("/").lower()
        if origin in self.allowed_origins:
            return True
        # "null" (sandboxed frames, file:// pages) has no host and never matches.
        netloc = urlsplit(origin).netloc
        return bool(netloc) and netloc == host_header.strip().lower()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] not in SAFE_METHODS:
            headers = Headers(scope=scope)
            origin = headers.get("origin")
            if origin is not None and not self.is_allowed(origin, headers.get("host", "")):
                response = JSONResponse({"detail": CROSS_ORIGIN_DETAIL}, status_code=403)
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)
