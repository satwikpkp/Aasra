"""Bounded retries for read-like provider calls. Never used for Mem0 writes."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from typing import TypeVar

import httpx

T = TypeVar("T")

RETRYABLE_STATUS = {429, 502, 503, 504}


def is_retryable_http_error(exc: BaseException) -> bool:
    if isinstance(exc, (httpx.TimeoutException, httpx.ConnectError, httpx.ReadError)):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in RETRYABLE_STATUS
    return False


async def retry_once(
    operation: Callable[[], Awaitable[T]],
    *,
    delay_s: float = 0.35,
) -> T:
    try:
        return await operation()
    except Exception as exc:
        if not is_retryable_http_error(exc):
            raise
        await asyncio.sleep(delay_s)
        return await operation()
