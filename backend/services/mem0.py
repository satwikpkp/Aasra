"""All Mem0 Cloud calls go through this module."""

from __future__ import annotations

import logging
from typing import Any

import httpx

from config import settings
from services.retry import retry_once

logger = logging.getLogger(__name__)

MEM0_BASE = "https://api.mem0.ai/v1"


class Mem0Error(Exception):
    pass


def _headers() -> dict[str, str]:
    if not settings.mem0_api_key:
        raise Mem0Error("MEM0_API_KEY is not configured")
    return {
        "Authorization": f"Token {settings.mem0_api_key}",
        "Content-Type": "application/json",
    }


async def remember_text(
    text: str,
    user_id: str,
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Ingest text into Mem0 for the given user/profile."""
    url = f"{MEM0_BASE}/memories/"
    body: dict[str, Any] = {
        "messages": [{"role": "user", "content": text}],
        "user_id": user_id,
    }
    if metadata:
        body["metadata"] = metadata

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(url, headers=_headers(), json=body)
            response.raise_for_status()
            return response.json()
    except httpx.TimeoutException as exc:
        logger.exception("Mem0 remember timed out")
        raise Mem0Error("Saving to care memory timed out. Try again.") from exc
    except httpx.HTTPStatusError as exc:
        logger.exception("Mem0 remember failed")
        raise Mem0Error("Could not save to care memory. Try again.") from exc
    except httpx.HTTPError as exc:
        logger.exception("Mem0 remember request failed")
        raise Mem0Error("Could not reach care memory. Try again.") from exc


async def search_memories(query: str, user_id: str) -> list[dict[str, Any]]:
    """Search Mem0 for relevant memories and return the raw result items."""
    url = f"{MEM0_BASE}/memories/search/"
    body = {
        "query": query,
        "user_id": user_id,
    }

    async def _post() -> list[dict[str, Any]]:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(url, headers=_headers(), json=body)
            response.raise_for_status()
            return _extract_memory_list(response.json())

    try:
        return await retry_once(_post)
    except httpx.TimeoutException as exc:
        logger.exception("Mem0 recall timed out")
        raise Mem0Error("Reading care memory timed out. Try again.") from exc
    except httpx.HTTPStatusError as exc:
        logger.exception("Mem0 recall failed")
        raise Mem0Error("Could not read care memory. Try again.") from exc
    except httpx.HTTPError as exc:
        logger.exception("Mem0 recall request failed")
        raise Mem0Error("Could not reach care memory. Try again.") from exc


async def recall(query: str, user_id: str) -> str:
    """Search Mem0 for relevant memories and return them as plain text."""
    return _extract_text(await search_memories(query, user_id))


async def list_memories(user_id: str) -> list[dict[str, Any]]:
    """Return stored memories for a profile user_id."""
    url = f"{MEM0_BASE}/memories/"
    params = {"user_id": user_id, "page_size": 100}

    async def _get() -> list[dict[str, Any]]:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.get(url, headers=_headers(), params=params)
            response.raise_for_status()
            return _extract_memory_list(response.json())

    try:
        return await retry_once(_get)
    except httpx.TimeoutException as exc:
        logger.exception("Mem0 list timed out")
        raise Mem0Error("Loading care memory timed out. Try again.") from exc
    except httpx.HTTPStatusError as exc:
        logger.exception("Mem0 list failed")
        raise Mem0Error("Could not load care memory. Try again.") from exc
    except httpx.HTTPError as exc:
        logger.exception("Mem0 list request failed")
        raise Mem0Error("Could not reach care memory. Try again.") from exc


async def update_memory(memory_id: str, text: str) -> dict[str, Any]:
    """Replace the text of an existing memory."""
    url = f"{MEM0_BASE}/memories/{memory_id}/"
    body = {"text": text}

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.put(url, headers=_headers(), json=body)
            response.raise_for_status()
            data = response.json()
            return data if isinstance(data, dict) else {"id": memory_id}
    except httpx.TimeoutException as exc:
        logger.exception("Mem0 update timed out")
        raise Mem0Error("Updating care memory timed out. Try again.") from exc
    except httpx.HTTPStatusError as exc:
        logger.exception("Mem0 update failed")
        raise Mem0Error("Could not update care memory. Try again.") from exc
    except httpx.HTTPError as exc:
        logger.exception("Mem0 update request failed")
        raise Mem0Error("Could not reach care memory. Try again.") from exc


def _extract_memory_list(payload: Any) -> list[dict[str, Any]]:
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)]
    if not isinstance(payload, dict):
        return []
    for key in ("results", "memories", "data"):
        value = payload.get(key)
        if isinstance(value, list):
            return [item for item in value if isinstance(item, dict)]
    return []


def _extract_text(results: Any) -> str:
    """Pull the memory text out of Mem0 search results."""
    if not isinstance(results, list):
        return str(results).strip()

    parts: list[str] = []
    for item in results:
        if not isinstance(item, dict):
            parts.append(str(item))
            continue
        # Mem0 search returns items with a "memory" field
        if item.get("memory"):
            parts.append(str(item["memory"]))
        elif item.get("text"):
            parts.append(str(item["text"]))

    return "\n".join(p for p in parts if p).strip()
