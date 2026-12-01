"""Small in-memory sliding-window rate limiter for abuse-prone endpoints (login/register/upload).

Per-process only: fine for a single Render instance. For multi-instance deployments swap the
storage for Redis.
"""
import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import Request

from app.core.exceptions import AppError


class RateLimiter:
    def __init__(self, max_requests: int, window_seconds: int, name: str = "requests") -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.name = name
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    def __call__(self, request: Request) -> None:
        client = request.client.host if request.client else "unknown"
        now = time.monotonic()
        with self._lock:
            hits = self._hits[client]
            while hits and now - hits[0] > self.window_seconds:
                hits.popleft()
            if len(hits) >= self.max_requests:
                raise AppError(
                    "Too many attempts. Please wait a minute and try again.",
                    status_code=429,
                    code="rate_limited",
                )
            hits.append(now)
            if len(self._hits) > 10_000:  # bound memory
                for key in [k for k, v in self._hits.items() if not v]:
                    del self._hits[key]


auth_rate_limiter = RateLimiter(max_requests=20, window_seconds=60, name="auth")
