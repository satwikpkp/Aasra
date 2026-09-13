"""Parent-authored emergency card: structured fields, freshness, and legacy text."""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any

STALE_AFTER_DAYS = 90

PHONE_ALLOWED = re.compile(r"^[+]?[\d\s().\-]{7,32}$")


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def parse_iso(value: str | None) -> datetime | None:
    if not value or not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def phone_digit_count(value: str) -> int:
    return sum(ch.isdigit() for ch in value)


def is_valid_phone(value: str) -> bool:
    stripped = value.strip()
    if not PHONE_ALLOWED.fullmatch(stripped):
        return False
    return phone_digit_count(stripped) >= 7


def _clean_text(value: str | None, *, max_len: int) -> str:
    return (value or "").strip()[:max_len]


def _line_from_mapping(raw: Any) -> dict[str, str] | None:
    if isinstance(raw, str):
        name = raw.strip()
        if not name:
            return None
        return {"name": name[:120], "detail": ""}
    if not isinstance(raw, dict):
        return None
    name = _clean_text(str(raw.get("name") or ""), max_len=120)
    if not name:
        return None
    detail = _clean_text(str(raw.get("detail") or ""), max_len=240)
    return {"name": name, "detail": detail}


def _contact_from_mapping(raw: Any) -> dict[str, str] | None:
    if not isinstance(raw, dict):
        return None
    name = _clean_text(str(raw.get("name") or ""), max_len=80)
    phone = _clean_text(str(raw.get("phone") or ""), max_len=32)
    if not name or not phone:
        return None
    relationship = _clean_text(str(raw.get("relationship") or ""), max_len=80)
    return {"name": name, "phone": phone, "relationship": relationship}


def format_line(item: dict[str, str]) -> str:
    detail = item.get("detail") or ""
    if detail:
        return f"{item['name']} — {detail}"
    return item["name"]


def format_contact(item: dict[str, str]) -> str:
    relationship = item.get("relationship") or ""
    if relationship:
        return f"{item['name']} ({relationship}): {item['phone']}"
    return f"{item['name']}: {item['phone']}"


def format_emergency_content(
    *,
    display_name: str,
    conditions: list[dict[str, str]],
    allergies: list[dict[str, str]],
    medications: list[dict[str, str]],
    contacts: list[dict[str, str]],
    notes: str,
) -> str:
    blocks: list[str] = []
    if display_name:
        blocks.append(display_name)
    if conditions:
        blocks.append("Critical conditions:")
        blocks.extend(f"- {format_line(item)}" for item in conditions)
    if allergies:
        blocks.append("Allergies:")
        blocks.extend(f"- {format_line(item)}" for item in allergies)
    if medications:
        blocks.append("Medications:")
        blocks.extend(f"- {format_line(item)}" for item in medications)
    if contacts:
        blocks.append("Emergency contacts:")
        blocks.extend(f"- {format_contact(item)}" for item in contacts)
    if notes:
        blocks.append("Other:")
        blocks.append(notes)
    return "\n".join(blocks).strip()


def missing_required_fields(
    *,
    display_name: str,
    allergies: list[dict[str, str]],
    medications: list[dict[str, str]],
    contacts: list[dict[str, str]],
) -> list[str]:
    missing: list[str] = []
    if not display_name.strip():
        missing.append("name")
    if not allergies:
        missing.append("allergies")
    if not medications:
        missing.append("medications")
    if not contacts:
        missing.append("contacts")
    return missing


def verification_status(
    *,
    content: str,
    structured: bool,
    missing: list[str],
    verified_at: str | None,
    now: datetime | None = None,
) -> str:
    if not content.strip() and not structured:
        return "empty"
    if missing:
        return "incomplete"
    if not structured or not verified_at:
        return "not_verified"
    parsed = parse_iso(verified_at)
    if parsed is None:
        return "not_verified"
    moment = now or _utcnow()
    if moment - parsed > timedelta(days=STALE_AFTER_DAYS):
        return "stale"
    return "verified"


def normalize_stored_data(raw: Any) -> dict[str, Any]:
    data = raw if isinstance(raw, dict) else {}
    conditions = [
        item
        for item in (_line_from_mapping(row) for row in (data.get("conditions") or []))
        if item
    ]
    allergies = [
        item
        for item in (_line_from_mapping(row) for row in (data.get("allergies") or []))
        if item
    ]
    medications = [
        item
        for item in (_line_from_mapping(row) for row in (data.get("medications") or []))
        if item
    ]
    contacts = [
        item
        for item in (_contact_from_mapping(row) for row in (data.get("contacts") or []))
        if item
    ]
    return {
        "display_name": _clean_text(str(data.get("display_name") or ""), max_len=120),
        "conditions": conditions,
        "allergies": allergies,
        "medications": medications,
        "contacts": contacts,
        "notes": _clean_text(str(data.get("notes") or ""), max_len=2000),
        "verified_at": data.get("verified_at") if isinstance(data.get("verified_at"), str) else None,
    }


def build_emergency_payload(
    *,
    profile_name: str,
    content: str | None,
    stored: Any = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    data = normalize_stored_data(stored)
    display_name = data["display_name"] or (profile_name or "").strip()
    notes = data["notes"]
    structured = stored is not None and isinstance(stored, dict) and bool(
        data["display_name"]
        or data["conditions"]
        or data["allergies"]
        or data["medications"]
        or data["contacts"]
        or data["notes"]
        or data["verified_at"]
    )
    text = (content or "").strip()
    if not text and structured:
        text = format_emergency_content(
            display_name=display_name,
            conditions=data["conditions"],
            allergies=data["allergies"],
            medications=data["medications"],
            contacts=data["contacts"],
            notes=notes,
        )
    elif text and not structured:
        notes = notes or text

    missing = missing_required_fields(
        display_name=display_name,
        allergies=data["allergies"],
        medications=data["medications"],
        contacts=data["contacts"],
    )
    status = verification_status(
        content=text,
        structured=structured,
        missing=missing,
        verified_at=data["verified_at"],
        now=now,
    )
    return {
        "content": text,
        "profile_name": (profile_name or "").strip(),
        "display_name": display_name,
        "conditions": data["conditions"],
        "allergies": data["allergies"],
        "medications": data["medications"],
        "contacts": data["contacts"],
        "notes": notes if structured else (notes or text),
        "verified_at": data["verified_at"] if structured else None,
        "verification_status": status,
        "missing_fields": missing,
        "structured": structured,
    }


def prepare_legacy_save(content: str, profile_name: str) -> tuple[str, dict[str, Any]]:
    text = content.strip()
    data = {
        "display_name": (profile_name or "").strip(),
        "conditions": [],
        "allergies": [],
        "medications": [],
        "contacts": [],
        "notes": text[:2000],
        "verified_at": None,
    }
    return text, data


def prepare_structured_save(
    *,
    display_name: str,
    conditions: list[dict[str, str]],
    allergies: list[dict[str, str]],
    medications: list[dict[str, str]],
    contacts: list[dict[str, str]],
    notes: str,
    verified_at: str | None = None,
) -> tuple[str, dict[str, Any]]:
    stamp = verified_at or _utcnow().isoformat()
    data = {
        "display_name": display_name.strip(),
        "conditions": conditions,
        "allergies": allergies,
        "medications": medications,
        "contacts": contacts,
        "notes": notes.strip(),
        "verified_at": stamp,
    }
    content = format_emergency_content(
        display_name=data["display_name"],
        conditions=conditions,
        allergies=allergies,
        medications=medications,
        contacts=contacts,
        notes=notes.strip(),
    )
    return content, data
