"""Firestore access for app state (profiles + caregiver link tokens)."""

from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
from typing import Any

import firebase_admin
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials, firestore

from config import settings
from services.caregiver_access import (
    CARE_LINK_INVALID,
    LINK_IN_USE,
    MISSING_SESSION,
    START_SHIFT_REQUIRED,
    as_iso,
    evaluate_link,
    link_ttl,
    session_has_expired,
    token_preview,
    utcnow,
)

logger = logging.getLogger(__name__)

PROFILES = "profiles"
LINKS = "caregiver_links"


class FirestoreError(Exception):
    pass


class AuthError(Exception):
    pass


def _utcnow() -> datetime:
    return utcnow()


def _ensure_firebase() -> None:
    if firebase_admin._apps:
        return
    try:
        cred = credentials.Certificate(settings.firebase_service_account_path)
        firebase_admin.initialize_app(cred)
    except Exception as exc:
        logger.exception("Firebase init failed")
        raise FirestoreError(
            "Firebase is not configured. Set FIREBASE_SERVICE_ACCOUNT_PATH."
        ) from exc


def _db():
    _ensure_firebase()
    return firestore.client(database_id="careloop-db")


def _hash_secret(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def verify_id_token(id_token: str) -> str:
    """Verify a Firebase ID token and return its uid. Never trust a client-supplied uid."""
    _ensure_firebase()
    try:
        decoded = firebase_auth.verify_id_token(id_token)
    except Exception as exc:
        raise AuthError("Invalid or expired authentication token.") from exc
    uid = decoded.get("uid")
    if not isinstance(uid, str) or not uid:
        raise AuthError("Invalid or expired authentication token.")
    return uid


async def create_profile(*, name: str, admin_uid: str | None = None) -> dict[str, Any]:
    db = _db()
    doc_ref = db.collection(PROFILES).document()
    payload = {
        "name": name.strip(),
        "admin_uid": admin_uid,
        "created_at": _utcnow(),
        "memory_version": 0,
        "handover_cache": None,
        "handover_version": -1,
        "handover_generated_at": None,
    }
    doc_ref.set(payload)
    return {"profile_id": doc_ref.id, **payload}


async def get_profile(profile_id: str) -> dict[str, Any] | None:
    db = _db()
    snap = db.collection(PROFILES).document(profile_id).get()
    if not snap.exists:
        return None
    data = snap.to_dict() or {}
    return {"profile_id": snap.id, **data}


async def get_profile_by_uid(uid: str) -> dict[str, Any] | None:
    """Look up the first active profile owned by this Firebase UID."""
    if not uid:
        return None
    db = _db()
    query = db.collection(PROFILES).where("admin_uid", "==", uid).limit(1)
    matches = list(query.stream())
    if not matches:
        return None
    snap = matches[0]
    data = snap.to_dict() or {}
    return {"profile_id": snap.id, **data}


async def assign_admin_uid(profile_id: str, uid: str) -> None:
    """Attach a Firebase UID to a profile that was created before auth was wired."""
    db = _db()
    db.collection(PROFILES).document(profile_id).update({"admin_uid": uid})


def serialize_caregiver_link(link: dict[str, Any], *, include_secret: bool = False) -> dict[str, Any]:
    """Public link record. Raw invite token is included only at creation time."""
    raw = link.get("token") if include_secret else None
    preview = link.get("token_preview")
    if not preview and isinstance(link.get("token"), str):
        preview = token_preview(str(link["token"]))
    
    expires_at = link.get("expires_at")
    if not expires_at and link.get("created_at"):
        from services.caregiver_access import as_aware
        created_at = as_aware(link.get("created_at"))
        if created_at:
            expires_at = created_at + link_ttl()

    record: dict[str, Any] = {
        "link_id": link["link_id"],
        "token_preview": preview or "••••",
        "status": evaluate_link(link),
        "caregiver_name": link.get("caregiver_name"),
        "locked_ip": None,
        "created_at": as_iso(link.get("created_at")),
        "expires_at": as_iso(expires_at),
        "last_used_at": as_iso(link.get("last_used_at")),
        "token": None,
        "url": None,
    }
    if include_secret and isinstance(raw, str) and raw:
        record["token"] = raw
        record["url"] = f"{settings.caregiver_link_base_url}/{raw}"
    return record


async def create_caregiver_link(profile_id: str) -> dict[str, Any]:
    profile = await get_profile(profile_id)
    if not profile:
        raise FirestoreError("Profile not found.")

    token = secrets.token_urlsafe(24)
    created = _utcnow()
    db = _db()
    doc_ref = db.collection(LINKS).document()
    payload = {
        "token_hash": _hash_secret(token),
        "token_preview": token_preview(token),
        "profile_id": profile_id,
        "status": "active",
        "caregiver_name": None,
        "session_hash": None,
        "session_started_at": None,
        "created_at": created,
        "expires_at": created + link_ttl(),
        "last_used_at": None,
    }
    doc_ref.set(payload)
    return serialize_caregiver_link(
        {"link_id": doc_ref.id, "token": token, **payload},
        include_secret=True,
    )


async def list_caregiver_links(profile_id: str) -> list[dict[str, Any]]:
    db = _db()
    # Single-field query only — avoids composite index requirement.
    query = db.collection(LINKS).where("profile_id", "==", profile_id)
    links: list[dict[str, Any]] = []
    for snap in query.stream():
        data = snap.to_dict() or {}
        links.append(serialize_caregiver_link({"link_id": snap.id, **data}))
    links.sort(key=lambda item: item.get("created_at") or "", reverse=True)
    return links


async def revoke_caregiver_link(profile_id: str, link_id: str) -> None:
    db = _db()
    doc_ref = db.collection(LINKS).document(link_id)
    snap = doc_ref.get()
    if not snap.exists:
        raise FirestoreError("Link not found.")
    data = snap.to_dict() or {}
    if data.get("profile_id") != profile_id:
        raise FirestoreError("Link not found.")
    # Immediate session invalidation: status + drop the session secret hash.
    doc_ref.update({
        "status": "revoked",
        "revoked_at": _utcnow(),
        "session_hash": None,
    })


def _link_from_snap(snap: Any) -> dict[str, Any]:
    data = snap.to_dict() or {}
    return {"link_id": snap.id, **data}


async def _lookup_caregiver_link(token: str) -> dict[str, Any] | None:
    db = _db()
    hashed = _hash_secret(token)
    hashed_matches = list(db.collection(LINKS).where("token_hash", "==", hashed).limit(1).stream())
    if hashed_matches:
        return _link_from_snap(hashed_matches[0])
    # Legacy plaintext tokens created before Phase 7.
    legacy = list(db.collection(LINKS).where("token", "==", token).limit(1).stream())
    if legacy:
        return _link_from_snap(legacy[0])
    return None


async def validate_caregiver_token(token: str) -> dict[str, Any]:
    """Confirm the invite token exists and is active. Does not grant shift access by itself."""
    link = await _lookup_caregiver_link(token)
    if not link:
        raise FirestoreError(CARE_LINK_INVALID)
    status = evaluate_link(link)
    if status in {"revoked", "expired"}:
        raise FirestoreError(CARE_LINK_INVALID)
    return link


async def start_caregiver_session(token: str, caregiver_name: str) -> dict[str, Any]:
    """Register the caregiver name and bind a one-time session secret (not an IP address)."""
    link = await validate_caregiver_token(token)
    if link.get("session_hash"):
        raise FirestoreError(LINK_IN_USE)

    session_token = secrets.token_urlsafe(32)
    started = _utcnow()
    db = _db()
    doc_ref = db.collection(LINKS).document(link["link_id"])
    doc_ref.update({
        "caregiver_name": caregiver_name.strip(),
        "session_hash": _hash_secret(session_token),
        "session_started_at": started,
        "last_used_at": started,
    })
    return {
        "link_id": link["link_id"],
        "caregiver_name": caregiver_name.strip(),
        "session_token": session_token,
    }


async def validate_caregiver_session(token: str, session_token: str | None) -> dict[str, Any]:
    """Require the invite token plus the session secret issued at shift start."""
    link = await validate_caregiver_token(token)
    stored_hash = link.get("session_hash")
    if not stored_hash:
        raise FirestoreError(START_SHIFT_REQUIRED)
    if not session_token:
        raise FirestoreError(MISSING_SESSION)
    if not hmac.compare_digest(str(stored_hash), _hash_secret(session_token)):
        raise FirestoreError(CARE_LINK_INVALID)
    if session_has_expired(link):
        raise FirestoreError(CARE_LINK_INVALID)

    db = _db()
    db.collection(LINKS).document(link["link_id"]).update({"last_used_at": _utcnow()})
    return link


async def bump_memory_version(profile_id: str) -> int:
    """Increment the memory_version counter. Returns the new version number."""
    db = _db()
    doc_ref = db.collection(PROFILES).document(profile_id)
    snap = doc_ref.get()
    current = (snap.to_dict() or {}).get("memory_version", 0)
    new_version = current + 1
    doc_ref.update({"memory_version": new_version, "memory_updated_at": _utcnow()})
    return new_version


async def update_profile_name(profile_id: str, name: str) -> dict[str, Any]:
    db = _db()
    doc_ref = db.collection(PROFILES).document(profile_id)
    snap = doc_ref.get()
    if not snap.exists:
        raise FirestoreError("Profile not found.")
    trimmed = name.strip()
    doc_ref.update({"name": trimmed})
    data = snap.to_dict() or {}
    return {"profile_id": profile_id, **data, "name": trimmed}


def _as_iso(value: Any) -> str | None:
    return as_iso(value)


async def get_handover_cache(profile_id: str) -> tuple[Any, int, int, str | None]:
    """Returns (cached_payload, handover_version, memory_version, generated_at)."""
    db = _db()
    snap = db.collection(PROFILES).document(profile_id).get()
    data = snap.to_dict() or {}
    return (
        data.get("handover_cache"),
        data.get("handover_version", -1),
        data.get("memory_version", 0),
        _as_iso(data.get("handover_generated_at")),
    )


async def set_handover_cache(
    profile_id: str,
    payload: dict[str, Any],
    version: int,
    generated_at: str,
) -> None:
    """Persist the generated handover payload and the version it was generated at."""
    db = _db()
    db.collection(PROFILES).document(profile_id).update({
        "handover_cache": payload,
        "handover_version": version,
        "handover_generated_at": generated_at,
    })


async def get_emergency_card_record(profile_id: str) -> dict[str, Any]:
    """Return profile name plus stored emergency card text and structured data."""
    db = _db()
    snap = db.collection(PROFILES).document(profile_id).get()
    data = snap.to_dict() or {}
    return {
        "profile_name": data.get("name") or "",
        "emergency_card": data.get("emergency_card") or "",
        "emergency_card_data": data.get("emergency_card_data"),
    }


async def get_emergency_card(profile_id: str) -> str | None:
    """Return the parent-authored emergency card text, or None if not set."""
    record = await get_emergency_card_record(profile_id)
    return record["emergency_card"] or None


async def set_emergency_card_record(
    profile_id: str,
    content: str,
    data: dict[str, Any],
) -> None:
    """Persist the emergency card text and structured fields together."""
    db = _db()
    db.collection(PROFILES).document(profile_id).update({
        "emergency_card": content.strip(),
        "emergency_card_data": data,
    })


async def set_emergency_card(profile_id: str, content: str) -> None:
    """Persist the parent-authored emergency card text (legacy notes-only)."""
    record = await get_emergency_card_record(profile_id)
    from services.emergency_card import prepare_legacy_save

    text, payload = prepare_legacy_save(content, record["profile_name"])
    await set_emergency_card_record(profile_id, text, payload)


async def record_upload(profile_id: str, filename: str, content_type: str, chars: int, text: str = "") -> dict[str, Any]:
    """Record an upload event in Firestore."""
    db = _db()
    doc_ref = db.collection(PROFILES).document(profile_id).collection("uploads").document()
    payload = {
        "filename": filename,
        "content_type": content_type,
        "extracted_chars": chars,
        "text": text,
        "created_at": _utcnow()
    }
    doc_ref.set(payload)
    return {"upload_id": doc_ref.id, "created_at": as_iso(payload["created_at"]), **payload}


async def list_uploads(profile_id: str) -> list[dict[str, Any]]:
    """List upload history for a profile."""
    db = _db()
    query = db.collection(PROFILES).document(profile_id).collection("uploads")
    records = []
    for snap in query.stream():
        data = snap.to_dict() or {}
        data["created_at"] = as_iso(data.get("created_at"))
        records.append({"upload_id": snap.id, **data})
    records.sort(key=lambda item: item.get("created_at") or "", reverse=True)
    return records

async def get_upload(profile_id: str, upload_id: str) -> dict[str, Any] | None:
    """Get a specific upload record."""
    db = _db()
    snap = db.collection(PROFILES).document(profile_id).collection("uploads").document(upload_id).get()
    if not snap.exists:
        return None
    data = snap.to_dict() or {}
    data["created_at"] = as_iso(data.get("created_at"))
    return {"upload_id": snap.id, **data}
