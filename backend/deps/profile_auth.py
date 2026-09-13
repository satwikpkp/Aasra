"""Shared route dependencies for verified Firebase Auth and profile ownership."""

from __future__ import annotations

from typing import Any

from fastapi import Depends, Header, HTTPException

from services import firebase
from services.firebase import AuthError, FirestoreError


async def require_firebase_uid(
    authorization: str | None = Header(default=None),
) -> str:
    """Return the Firebase UID from a verified ID token. Do not trust client UIDs."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=401,
            detail="Authorization Bearer token required.",
        )
    id_token = authorization.split(" ", 1)[1].strip()
    if not id_token:
        raise HTTPException(
            status_code=401,
            detail="Authorization Bearer token required.",
        )
    try:
        return firebase.verify_id_token(id_token)
    except AuthError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


async def require_owned_profile(
    profile_id: str,
    uid: str = Depends(require_firebase_uid),
) -> dict[str, Any]:
    """Verify the authenticated caller owns this profile. Does not claim unowned profiles."""
    try:
        profile = await firebase.get_profile(profile_id)
    except FirestoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    if not profile or profile.get("admin_uid") != uid:
        # Same 404 for missing and not-owned so callers cannot probe private profiles.
        raise HTTPException(status_code=404, detail="Profile not found.")

    return profile
