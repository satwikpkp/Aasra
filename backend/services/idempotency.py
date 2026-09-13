"""In-process idempotency for expensive write routes.

No job queue. Successful responses are replayed for a short TTL so a client
retry cannot create a second Mem0 memory. Failed attempts are not cached.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, TypeVar

TTL_SECONDS = 15 * 60
MAX_ENTRIES = 400
WAIT_SECONDS = 90.0

T = TypeVar("T")


class IdempotencyConflict(Exception):
    pass


@dataclass
class _Record:
    event: asyncio.Event
    status: str  # pending | done
    value: Any = None
    expires_at: float = 0.0


_lock = asyncio.Lock()
_store: dict[str, _Record] = {}


def reset_idempotency_store() -> None:
    _store.clear()


def normalize_key(raw: str | None) -> str | None:
    if raw is None:
        return None
    key = raw.strip()
    if not key:
        return None
    if len(key) > 128:
        raise IdempotencyConflict("Idempotency-Key is too long.")
    return key


def _cache_key(scope: str, profile_id: str, key: str) -> str:
    return f"{scope}:{profile_id}:{key}"


def _prune(now: float) -> None:
    expired = [name for name, record in _store.items() if record.expires_at <= now]
    for name in expired:
        _store.pop(name, None)
    if len(_store) <= MAX_ENTRIES:
        return
    oldest = sorted(_store.items(), key=lambda item: item[1].expires_at)
    for name, _record in oldest[: max(0, len(_store) - MAX_ENTRIES)]:
        _store.pop(name, None)


async def run_idempotent(
    scope: str,
    profile_id: str,
    raw_key: str | None,
    operation: Callable[[], Awaitable[T]],
) -> tuple[T, bool]:
    """Run operation, or replay a successful result for the same key.

    Returns (result, replayed).
    """
    key = normalize_key(raw_key)
    if key is None:
        return await operation(), False

    cache_key = _cache_key(scope, profile_id, key)
    now = time.monotonic()

    async with _lock:
        _prune(now)
        record = _store.get(cache_key)
        if record is None or record.expires_at <= now:
            record = _Record(
                event=asyncio.Event(),
                status="pending",
                expires_at=now + TTL_SECONDS,
            )
            _store[cache_key] = record
            owner = True
        else:
            owner = False

    if not owner:
        try:
            await asyncio.wait_for(record.event.wait(), timeout=WAIT_SECONDS)
        except TimeoutError as exc:
            raise IdempotencyConflict("A matching request is still processing.") from exc
        if record.status == "done":
            return record.value, True
        return await operation(), False

    try:
        value = await operation()
    except Exception:
        async with _lock:
            current = _store.get(cache_key)
            if current is record:
                _store.pop(cache_key, None)
        record.event.set()
        raise

    record.value = value
    record.status = "done"
    record.expires_at = time.monotonic() + TTL_SECONDS
    record.event.set()
    return value, False
