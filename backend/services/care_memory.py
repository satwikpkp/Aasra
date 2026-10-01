"""High-level care memory flows: recall from Mem0, phrase with Groq."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from config import mem0_user_id
from services import firebase, mem0, groq
from services.ops_log import log_event

CATEGORIES = (
    "medication",
    "routine",
    "preference",
    "symptom",
    "appointment",
    "contact",
    "note",
)
DEFAULT_CATEGORY = "note"
HEADER_SEPARATOR = "\n---\n"

HANDOVER_SYSTEM = (
    "You write short shift handover summaries for caregivers. Use only the provided "
    "saved care facts. Write 2-4 sentences in a calm, practical tone. "
    "Do not invent events, observations, or medication administration. "
    "Do not invent doses, times, or instructions that are not in the facts. "
    "Do not diagnose. If a section has no facts, omit it rather than guessing. "
    "Do not use markdown."
)

EMPTY_HANDOVER_SUMMARY = (
    "No care information has been added to this profile yet. "
    "Ask the parent to add details before your shift."
)

WATCH_CATEGORIES = {"medication", "symptom"}
UPCOMING_MARKERS = ("upcoming", "appointment", "scheduled", "tomorrow")
PENDING_MARKERS = ("pending", "still need", "need to", "follow up", "follow-up", "remind")
COMPLETED_MARKERS = ("completed", "already done", "already given")

CHAT_SYSTEM = (
    "You are a care assistant for families and caregivers. Answer using only the provided "
    "saved care facts. Be concise, practical, and friendly. Output plain text only — no bold, "
    "no asterisks, no headers, no markdown. "
    "Never diagnose, never invent medication names, doses, times, or instructions, and never "
    "claim certainty the facts do not support. "
    "If saved facts conflict, say they conflict and do not choose a winner. "
    "If the facts do not answer the question, say you do not have that information in the care "
    "profile. Do not offer general medical advice as if it were a stored fact."
    " For allergy questions, when the saved facts clearly answer the question, reply in "
    "one short sentence using the person's profile name when provided (for example, "
    "'Astha has a peanut allergy.'). Include only the recorded allergy name or names; "
    "do not add a preface, disclaimer, or advice. If allergy facts conflict, state that."
)

NO_MATCH_ANSWER = (
    "I don't have that information in the care profile yet. "
    "I can't invent care details or medication instructions."
)

NO_MATCH_WHY = "No care facts are saved on this profile yet."

GENERAL_GUIDANCE_ANSWER = (
    "I don't have a saved care fact that answers this. "
    "This is general guidance only — not something stored in the care profile. "
    "I can't invent medications, doses, or times. Ask the parent or add a saved fact "
    "if this should be on file."
)

GENERAL_GUIDANCE_WHY = (
    "No saved care fact matched this question, so this is not from care memory."
)

SUGGESTION_BY_CATEGORY = {
    "medication": "What medications are listed?",
    "routine": "What is the usual daily routine?",
    "preference": "What preferences should I follow?",
    "symptom": "What symptoms have been noted?",
    "appointment": "Are there upcoming appointments?",
    "contact": "Who should I contact?",
    "note": "What else is saved in the care notes?",
}


def normalize_category(value: str | None) -> str:
    if value in CATEGORIES:
        return value
    return DEFAULT_CATEGORY


def format_memory_text(
    text: str,
    *,
    category: str = DEFAULT_CATEGORY,
    source: str | None = None,
    verified_by: str | None = None,
    important: bool = False,
) -> str:
    header = [
        f"CATEGORY: {normalize_category(category)}",
        f"SOURCE: {(source or '').strip()}",
        f"VERIFIED_BY: {(verified_by or '').strip()}",
        f"IMPORTANT: {'yes' if important else 'no'}",
        "KIND: saved_fact",
    ]
    return "\n".join(header) + HEADER_SEPARATOR + text.strip()


def parse_memory_text(raw: str) -> dict[str, Any]:
    text = (raw or "").strip()
    if HEADER_SEPARATOR in text or text.startswith("CATEGORY:"):
        lines = text.splitlines()
        fields: dict[str, str] = {}
        body_lines = []
        parsing_header = True
        
        for line in lines:
            if parsing_header:
                if line.strip() == "---":
                    parsing_header = False
                    continue
                if ":" in line:
                    key, value = line.split(":", 1)
                    if key.strip().upper() in {"CATEGORY", "SOURCE", "VERIFIED_BY", "IMPORTANT", "KIND"}:
                        fields[key.strip().upper()] = value.strip()
                        continue
                parsing_header = False
            body_lines.append(line)
            
        body = "\n".join(body_lines).strip()
        
        return {
            "text": body or text,
            "category": normalize_category(fields.get("CATEGORY")),
            "source": fields.get("SOURCE") or None,
            "verified_by": fields.get("VERIFIED_BY") or None,
            "important": fields.get("IMPORTANT", "").lower() in {"yes", "true", "1"},
            "kind": "saved_fact",
        }

    source = None
    if text.startswith("[Medical record:") and "]" in text:
        source = text[1 : text.index("]")].strip() or None

    return {
        "text": text,
        "category": DEFAULT_CATEGORY,
        "source": source,
        "verified_by": None,
        "important": False,
        "kind": "saved_fact",
    }


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    iso = getattr(value, "isoformat", None)
    if callable(iso):
        try:
            return str(iso())
        except Exception:
            return str(value)
    return str(value)


def _memory_id(item: dict[str, Any]) -> str:
    for key in ("id", "memory_id", "_id"):
        value = item.get(key)
        if isinstance(value, str) and value:
            return value
    return ""


def _memory_raw_text(item: dict[str, Any]) -> str:
    for key in ("memory", "text", "data"):
        value = item.get(key)
        if isinstance(value, str) and value.strip():
            return value
    return ""


async def remember_for_profile(
    profile_id: str,
    text: str,
    *,
    category: str = DEFAULT_CATEGORY,
    source: str | None = None,
    verified_by: str | None = None,
    important: bool = False,
) -> None:
    payload = format_memory_text(
        text,
        category=category,
        source=source,
        verified_by=verified_by,
        important=important,
    )
    await mem0.remember_text(
        payload,
        mem0_user_id(profile_id),
        metadata={
            "category": normalize_category(category),
            "source": (source or "").strip(),
            "verified_by": (verified_by or "").strip(),
            "important": important,
            "kind": "saved_fact",
        },
    )
    await firebase.bump_memory_version(profile_id)


async def list_memories_for_profile(profile_id: str) -> list[dict[str, Any]]:
    raw_items = await mem0.list_memories(mem0_user_id(profile_id))
    items: list[dict[str, Any]] = []
    for raw in raw_items:
        parsed = parse_memory_text(_memory_raw_text(raw))
        items.append(
            {
                "memory_id": _memory_id(raw),
                **parsed,
                "created_at": _iso(raw.get("created_at") or raw.get("createdAt")),
                "updated_at": _iso(raw.get("updated_at") or raw.get("updatedAt")),
            }
        )
    items.sort(key=lambda item: item.get("updated_at") or item.get("created_at") or "", reverse=True)
    return items


async def update_memory_for_profile(
    profile_id: str,
    memory_id: str,
    text: str,
    *,
    category: str = DEFAULT_CATEGORY,
    source: str | None = None,
    verified_by: str | None = None,
    important: bool = False,
) -> None:
    payload = format_memory_text(
        text,
        category=category,
        source=source,
        verified_by=verified_by,
        important=important,
    )
    await mem0.update_memory(memory_id, payload)
    await firebase.bump_memory_version(profile_id)


async def workspace_for_profile(profile: dict[str, Any]) -> dict[str, Any]:
    profile_id = str(profile.get("profile_id", ""))
    items = await list_memories_for_profile(profile_id)
    key_needs: list[str] = []
    for item in items:
        if item.get("important") or item.get("category") in {"medication", "symptom"}:
            snippet = " ".join(str(item.get("text") or "").split())[:140]
            if snippet:
                key_needs.append(snippet)
        if len(key_needs) >= 3:
            break
    last_updated = profile.get("memory_updated_at") or profile.get("created_at")
    empty = len(items) == 0
    return {
        "profile_id": profile_id,
        "name": profile.get("name") or "",
        "care_status": "empty" if empty else "active",
        "care_status_label": "No care facts yet" if empty else "Care facts on file",
        "key_needs": key_needs,
        "last_updated_at": _iso(last_updated),
        "memory_count": len(items),
    }


def _excerpt(text: str, limit: int = 180) -> str:
    return " ".join((text or "").split())[:limit]


def _sources_from_recall(raw_items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    sources: list[dict[str, Any]] = []
    for raw in raw_items:
        parsed = parse_memory_text(_memory_raw_text(raw))
        excerpt = _excerpt(str(parsed.get("text") or ""))
        if not excerpt:
            continue
        sources.append(
            {
                "memory_id": _memory_id(raw) or None,
                "category": parsed.get("category") or DEFAULT_CATEGORY,
                "excerpt": excerpt,
                "source": parsed.get("source"),
                "verified_by": parsed.get("verified_by"),
            }
        )
    return sources


def _source_field(source: dict[str, Any]) -> str:
    category = str(source.get("category") or "")
    text = str(source.get("excerpt") or "").lower()
    
    if "allerg" in text:
        if "food" in text or "peanut" in text or "nut" in text or "dairy" in text or "milk" in text:
            return "allergy_food"
        if "medication" in text or "drug" in text or "medicine" in text or "penicillin" in text:
            return "allergy_medication"
        return "allergy_general"
        
    return category

def _has_conflicting_sources(sources: list[dict[str, Any]]) -> bool:
    if len(sources) < 2:
        return False
    
    # Identify unique fields
    fields = [_source_field(s) for s in sources]
    unique_fields = set(fields)
    
    # If sources map to multiple fields, they are distinct facts, not a conflict
    if len(unique_fields) > 1:
        # Check if any single field has a contradiction within it
        for field in unique_fields:
            texts_for_field = {str(s.get("excerpt") or "").lower().strip() for s, f in zip(sources, fields) if f == field}
            if len(texts_for_field) >= 2:
                return True
        return False
        
    # All sources are in the same field
    # Only conflict if the texts are actually different
    texts = {str(s.get("excerpt") or "").lower().strip() for s in sources}
    if len(texts) >= 2:
        return True
        
    return False


def suggestions_from_memories(items: list[dict[str, Any]]) -> list[str]:
    """Build suggested questions from stored categories only. Do not invent topics."""
    if not items:
        return []
    present = {normalize_category(str(item.get("category") or "")) for item in items}
    suggestions = [
        SUGGESTION_BY_CATEGORY[category]
        for category in CATEGORIES
        if category in present
    ]
    combined = " ".join(str(item.get("text") or "") for item in items).lower()
    if "allerg" in combined:
        allergy_question = "Are there any allergies on file?"
        if allergy_question not in suggestions:
            suggestions.insert(0, allergy_question)
    return suggestions[:5]


async def suggest_questions(profile_id: str) -> list[str]:
    items = await list_memories_for_profile(profile_id)
    return suggestions_from_memories(items)


async def answer_question(
    profile_id: str, question: str, profile_name: str | None = None
) -> dict[str, Any]:
    raw_items = await mem0.search_memories(question, mem0_user_id(profile_id))
    sources = _sources_from_recall(raw_items)
    if not sources:
        stored = await list_memories_for_profile(profile_id)
        if not stored:
            log_event("chat_no_match", profile_id=profile_id, qchars=len(question))
            return {
                "answer": NO_MATCH_ANSWER,
                "grounding": "no_match",
                "sources": [],
                "why": NO_MATCH_WHY,
            }
        log_event("chat_general_guidance", profile_id=profile_id, qchars=len(question))
        return {
            "answer": GENERAL_GUIDANCE_ANSWER,
            "grounding": "general_guidance",
            "sources": [],
            "why": GENERAL_GUIDANCE_WHY,
        }

    conflict = _has_conflicting_sources(sources)
    why = (
        "More than one saved fact matched this question and they may not agree. "
        "Do not guess which is current."
        if conflict
        else "This answer uses saved care facts from the profile."
    )
    context_lines = []
    for item in sources:
        line = f"[{item['category']}] {item['excerpt']}"
        origin = item.get("source") or item.get("verified_by")
        if origin:
            line += f" (recorded by {origin})"
        context_lines.append(line)
    answer = await groq.phrase_response(
        system_prompt=CHAT_SYSTEM,
        user_prompt=(
            f"Person's profile name: {profile_name or 'not provided'}\n"
            f"Saved care facts:\n{chr(10).join(context_lines)}\n\n"
            f"Question: {question}\n"
            "If these facts do not answer the question, say you do not have that "
            "information in the care profile."
        ),
    )
    log_event(
        "chat_ok",
        profile_id=profile_id,
        qchars=len(question),
        sources=len(sources),
        conflict=int(conflict),
    )
    return {
        "answer": answer,
        "grounding": "care_memory",
        "sources": sources,
        "why": why,
    }


def _parse_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _memory_stamp(item: dict[str, Any]) -> datetime | None:
    return _parse_dt(item.get("updated_at")) or _parse_dt(item.get("created_at"))


def _handover_item(item: dict[str, Any], *, priority: str = "normal") -> dict[str, Any]:
    text = " ".join(str(item.get("text") or "").split())
    return {
        "text": text,
        "category": normalize_category(str(item.get("category") or DEFAULT_CATEGORY)),
        "memory_id": item.get("memory_id") or None,
        "source": item.get("source"),
        "verified_by": item.get("verified_by"),
        "confidence": "from_care_memory",
        "priority": priority,
        "excerpt": _excerpt(text),
    }


def _lower_text(item: dict[str, Any]) -> str:
    return str(item.get("text") or "").lower()


def _has_marker(text: str, markers: tuple[str, ...]) -> bool:
    return any(marker in text for marker in markers)


def _is_urgent_watch(item: dict[str, Any], text: str) -> bool:
    if item.get("important"):
        return True
    if "allerg" in text:
        return True
    return normalize_category(str(item.get("category") or "")) == "symptom"


def classify_handover_sections(items: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    """Place saved facts into handover sections. Never invent events or doses."""
    sections: dict[str, list[dict[str, Any]]] = {
        "completed": [],
        "pending": [],
        "upcoming": [],
        "watch_outs": [],
        "questions": [],
    }
    seen: set[str] = set()

    def add(section: str, item: dict[str, Any], *, priority: str = "normal") -> None:
        key = str(item.get("memory_id") or item.get("text") or "") + ":" + section
        if key in seen:
            return
        seen.add(key)
        sections[section].append(_handover_item(item, priority=priority))

    for item in items:
        text = _lower_text(item)
        category = normalize_category(str(item.get("category") or ""))
        placed = False
        if category in WATCH_CATEGORIES or item.get("important") or "allerg" in text:
            add("watch_outs", item, priority="urgent" if _is_urgent_watch(item, text) else "normal")
            placed = True
        if "?" in str(item.get("text") or ""):
            add("questions", item)
            placed = True
        if category == "appointment" or _has_marker(text, UPCOMING_MARKERS):
            add("upcoming", item)
            placed = True
        if _has_marker(text, PENDING_MARKERS):
            add("pending", item)
            placed = True
        if not placed and _has_marker(text, COMPLETED_MARKERS):
            add("completed", item)
    return sections


def _current_status(items: list[dict[str, Any]], sections: dict[str, list[dict[str, Any]]]) -> str:
    if not items:
        return "No care facts are saved yet."
    urgent = [row["text"] for row in sections["watch_outs"] if row.get("priority") == "urgent"]
    if urgent:
        return "Urgent items on file: " + "; ".join(urgent[:3]) + "."
    key_bits: list[str] = []
    for item in items:
        category = normalize_category(str(item.get("category") or ""))
        if item.get("important") or category in {"medication", "symptom", "appointment"}:
            snippet = " ".join(str(item.get("text") or "").split())[:140]
            if snippet:
                key_bits.append(snippet)
        if len(key_bits) >= 3:
            break
    if key_bits:
        return "On file: " + "; ".join(key_bits) + "."
    return f"{len(items)} saved care fact(s) on file. No urgent medications, symptoms, or allergies listed."


def _what_changed(
    items: list[dict[str, Any]],
    previous_generated_at: str | None,
) -> list[dict[str, Any]]:
    previous = _parse_dt(previous_generated_at)
    if previous is None:
        return []
    changed: list[dict[str, Any]] = []
    for item in items:
        stamp = _memory_stamp(item)
        if stamp is None or stamp <= previous:
            continue
        changed.append(_handover_item(item))
    return changed


def _deterministic_summary(
    status: str,
    sections: dict[str, list[dict[str, Any]]],
    what_changed: list[dict[str, Any]],
) -> str:
    parts = [status]
    labels = (
        ("Watch-outs", sections["watch_outs"]),
        ("Pending", sections["pending"]),
        ("Upcoming", sections["upcoming"]),
        ("Questions", sections["questions"]),
        ("Completed (parent-recorded)", sections["completed"]),
        ("Changed since last handover", what_changed),
    )
    for title, rows in labels:
        if not rows:
            continue
        parts.append(title + ": " + "; ".join(row["text"] for row in rows[:4]) + ".")
    parts.append(
        "This briefing uses saved care facts only. "
        "It does not record whether a medication was given."
    )
    return " ".join(parts)


def _facts_for_prompt(
    items: list[dict[str, Any]],
    sections: dict[str, list[dict[str, Any]]],
    what_changed: list[dict[str, Any]],
) -> str:
    lines: list[str] = []
    for item in items:
        line = f"[{normalize_category(str(item.get('category') or ''))}] {item.get('text')}"
        origin = item.get("source") or item.get("verified_by")
        if origin:
            line += f" (recorded by {origin})"
        lines.append(line)
    lines.append("Classified sections (do not add items that are not listed):")
    for name, rows in sections.items():
        labels = "; ".join(row["text"] for row in rows) if rows else "(none)"
        lines.append(f"{name}: {labels}")
    if what_changed:
        lines.append("Changed since last handover: " + "; ".join(row["text"] for row in what_changed))
    else:
        lines.append("Changed since last handover: (none recorded)")
    return "\n".join(lines)


def build_handover_payload(
    items: list[dict[str, Any]],
    *,
    previous_generated_at: str | None = None,
    generated_at: str | None = None,
    fallback: bool = False,
    fallback_reason: str | None = None,
    summary: str | None = None,
    from_cache: bool = False,
) -> dict[str, Any]:
    sections = classify_handover_sections(items)
    status = _current_status(items, sections)
    changed = _what_changed(items, previous_generated_at)
    body = summary or (
        EMPTY_HANDOVER_SUMMARY if not items else _deterministic_summary(status, sections, changed)
    )
    return {
        "summary": body,
        "current_status": status,
        "what_changed": changed,
        "completed": sections["completed"],
        "pending": sections["pending"],
        "upcoming": sections["upcoming"],
        "watch_outs": sections["watch_outs"],
        "questions": sections["questions"],
        "generated_at": generated_at,
        "from_cache": from_cache,
        "fallback": fallback,
        "fallback_reason": fallback_reason,
        "has_facts": bool(items),
    }


def _cache_is_structured(cached: Any) -> bool:
    return isinstance(cached, dict) and "summary" in cached and "watch_outs" in cached


async def generate_handover(profile_id: str, *, refresh: bool = False) -> dict[str, Any]:
    cached, handover_version, memory_version, generated_at = await firebase.get_handover_cache(
        profile_id
    )
    if (
        not refresh
        and _cache_is_structured(cached)
        and handover_version == memory_version
    ):
        payload = dict(cached)
        payload["from_cache"] = True
        payload.setdefault("generated_at", generated_at)
        log_event("handover_cache_hit", profile_id=profile_id)
        return payload

    items = await list_memories_for_profile(profile_id)
    now = datetime.now(timezone.utc).isoformat()
    payload = build_handover_payload(
        items,
        previous_generated_at=generated_at,
        generated_at=now,
    )
    if not items:
        return payload

    try:
        sections = {
            "completed": payload["completed"],
            "pending": payload["pending"],
            "upcoming": payload["upcoming"],
            "watch_outs": payload["watch_outs"],
            "questions": payload["questions"],
        }
        phrased = await groq.phrase_response(
            system_prompt=HANDOVER_SYSTEM,
            user_prompt=(
                "Write a short handover summary using only these saved facts.\n"
                f"{_facts_for_prompt(items, sections, payload['what_changed'])}"
            ),
            max_tokens=400,
        )
        if phrased.strip():
            payload["summary"] = phrased.strip()
            payload["fallback"] = False
            payload["fallback_reason"] = None
    except groq.GroqError as exc:
        payload["fallback"] = True
        payload["fallback_reason"] = str(exc)
        log_event("handover_fallback", profile_id=profile_id, facts=len(items))

    stored = {key: value for key, value in payload.items() if key != "from_cache"}
    await firebase.set_handover_cache(profile_id, stored, memory_version, now)
    log_event(
        "handover_generated",
        profile_id=profile_id,
        facts=len(items),
        fallback=int(bool(payload.get("fallback"))),
    )
    return payload


async def get_emergency_card_payload(profile_id: str) -> dict:
    """Return the structured emergency card, including legacy free-text cards."""
    record = await firebase.get_emergency_card_record(profile_id)
    from services.emergency_card import build_emergency_payload

    return build_emergency_payload(
        profile_name=record.get("profile_name") or "",
        content=record.get("emergency_card") or "",
        stored=record.get("emergency_card_data"),
    )


async def get_emergency_card(profile_id: str) -> str | None:
    """Return the parent-authored emergency card, or None if not written yet."""
    payload = await get_emergency_card_payload(profile_id)
    return payload["content"] or None


async def save_emergency_card(profile_id: str, body) -> dict:
    """Save a legacy or structured emergency card and return the GET payload shape."""
    record = await firebase.get_emergency_card_record(profile_id)
    from services.emergency_card import prepare_legacy_save, prepare_structured_save

    profile_name = record.get("profile_name") or ""
    if body.has_structured_fields:
        content, data = prepare_structured_save(
            display_name=(body.display_name or profile_name or "").strip(),
            conditions=[item.model_dump() for item in (body.conditions or [])],
            allergies=[item.model_dump() for item in (body.allergies or [])],
            medications=[item.model_dump() for item in (body.medications or [])],
            contacts=[item.model_dump() for item in (body.contacts or [])],
            notes=(body.notes or "").strip(),
        )
    else:
        content, data = prepare_legacy_save(body.content or "", profile_name)
    await firebase.set_emergency_card_record(profile_id, content, data)
    return await get_emergency_card_payload(profile_id)


async def set_emergency_card(profile_id: str, content: str) -> None:
    """Save the parent-authored emergency card to Firestore."""
    await firebase.set_emergency_card(profile_id, content)
