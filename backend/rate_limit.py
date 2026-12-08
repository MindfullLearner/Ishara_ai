"""Small in-memory rate limiter for the public auth endpoints.

Per process and per client IP: enough for a single server instance. When the
API runs behind several workers or servers, move this to a shared store
(e.g. Redis) so the limits hold across them.

The client IP is request.client.host. Behind a reverse proxy, set
TRUST_PROXY_HEADERS=true so the first X-Forwarded-For address is used, and only
do that when the proxy overwrites that header (otherwise clients can spoof it).
"""
import os
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status

_lock = threading.Lock()
_hits: dict[tuple[str, str], deque] = defaultdict(deque)


def _trust_proxy() -> bool:
    return os.getenv("TRUST_PROXY_HEADERS", "").strip().lower() in {"1", "true", "yes"}


def client_ip(request: Request) -> str:
    if _trust_proxy():
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def reset():
    """Forget every recorded hit (used by tests)."""
    with _lock:
        _hits.clear()


def rate_limit(bucket: str, limit: int, window_seconds: int):
    """FastAPI dependency: at most `limit` requests per `window_seconds` per IP."""

    def dependency(request: Request):
        key = (bucket, client_ip(request))
        now = time.monotonic()
        with _lock:
            hits = _hits[key]
            while hits and now - hits[0] >= window_seconds:
                hits.popleft()
            if len(hits) >= limit:
                retry_after = max(1, int(window_seconds - (now - hits[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many attempts. Please wait a few minutes and try again.",
                    headers={"Retry-After": str(retry_after)},
                )
            hits.append(now)

    return dependency
