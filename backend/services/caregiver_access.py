"""Caregiver invite/session policy: expiry, hashing, and privacy-safe errors."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from config import settings

CARE_LINK_INVALID = "This care link is not valid. Ask the parent for a new link."
LINK_IN_USE = "This care link is already in use. Ask the parent to generate a new link."
START_SHIFT_REQUIRED = "Open the care link and enter your name to start the shift."
MISSING_SESSION = "Missing caregiver session."
MISSING_TOKEN = "Missing caregiver token."


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def as_aware(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value
    iso = getattr(value, "isoformat", None)
    if callable(iso):
        value = iso()
    if isinstance(value, str):
        text = value.replace("Z", "+00:00")
        try:
            parsed = datetime.fromisoformat(text)
        except ValueError:
            return None
        if parsed.tzinfo is None:
            return parsed.replace(tzinfo=timezone.utc)
        return parsed
    return None


def as_iso(value: Any) -> str | None:
    aware = as_aware(value)
    if aware is None and value is None:
        return None
    if aware is not None:
        return aware.isoformat()
    return str(value)


def token_preview(token: str) -> str:
    trimmed = token.strip()
    if len(trimmed) < 8:
        return "••••"
    return f"{trimmed[:4]}…{trimmed[-4:]}"


def link_ttl() -> timedelta:
    hours = max(1, int(settings.caregiver_link_ttl_hours))
    return timedelta(hours=hours)


def session_ttl() -> timedelta:
    hours = max(1, int(settings.caregiver_session_ttl_hours))
    return timedelta(hours=hours)


def evaluate_link(data: dict[str, Any], *, now: datetime | None = None) -> str:
    """Return display/status: revoked, expired, in_use, or active (unused)."""
    moment = now or utcnow()
    if str(data.get("status") or "").lower() == "revoked":
        return "revoked"
    
    expires_at = as_aware(data.get("expires_at"))
    if expires_at is None:
        created_at = as_aware(data.get("created_at"))
        if created_at is not None:
            expires_at = created_at + link_ttl()
        else:
            expires_at = moment - timedelta(hours=1) # Immediately expire if no creation date either

    if expires_at is not None and expires_at <= moment:
        return "expired"
        
    if data.get("session_hash"):
        return "in_use"
    return "active"


def session_has_expired(data: dict[str, Any], *, now: datetime | None = None) -> bool:
    moment = now or utcnow()
    started = as_aware(data.get("session_started_at")) or as_aware(data.get("last_used_at"))
    if started is None:
        return False
    return started + session_ttl() <= moment


def public_caregiver_error(message: str) -> str:
    """Map internal failures to messages that do not reveal profile existence."""
    text = message.lower()
    if "already in use" in text:
        return LINK_IN_USE
    if "enter your name" in text or "start the shift" in text:
        return START_SHIFT_REQUIRED
    if "missing caregiver session" in text:
        return MISSING_SESSION
    return CARE_LINK_INVALID
