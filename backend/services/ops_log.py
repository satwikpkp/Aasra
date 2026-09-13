"""Structured logs for automation flows. Never log care text, tokens, or secrets."""

from __future__ import annotations

import logging
from typing import Any

logger = logging.getLogger("careloop.ops")


def log_event(event: str, **fields: Any) -> None:
    parts = [event]
    for key, value in fields.items():
        if value is None:
            continue
        parts.append(f"{key}={value}")
    logger.info(" ".join(parts))
