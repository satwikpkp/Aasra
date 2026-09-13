from fastapi import APIRouter, Depends, HTTPException

from deps.profile_auth import require_firebase_uid, require_owned_profile
from models.schemas import (
    CreateProfileRequest,
    ProfileResponse,
    UpdateProfileRequest,
    WorkspaceResponse,
)
from services import care_memory, firebase
from services.firebase import FirestoreError
from services.mem0 import Mem0Error

router = APIRouter(prefix="/profiles", tags=["profiles"])


@router.post("", response_model=ProfileResponse)
async def create_profile(
    body: CreateProfileRequest,
    uid: str = Depends(require_firebase_uid),
) -> ProfileResponse:
    try:
        profile = await firebase.create_profile(name=body.name, admin_uid=uid)
    except FirestoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return ProfileResponse(profile_id=profile["profile_id"], name=profile["name"])


@router.get("/mine", response_model=ProfileResponse | None)
async def get_my_profile(
    uid: str = Depends(require_firebase_uid),
) -> ProfileResponse | None:
    """Return the existing profile for this Firebase UID, or null if none exists."""
    profile = await firebase.get_profile_by_uid(uid)
    if not profile:
        return None
    return ProfileResponse(profile_id=profile["profile_id"], name=profile["name"])


@router.get("/{profile_id}", response_model=ProfileResponse)
async def get_profile(
    profile_id: str,
    profile: dict = Depends(require_owned_profile),
) -> ProfileResponse:
    return ProfileResponse(profile_id=profile["profile_id"], name=profile["name"])


@router.patch("/{profile_id}", response_model=ProfileResponse)
async def update_profile(
    profile_id: str,
    body: UpdateProfileRequest,
    _profile: dict = Depends(require_owned_profile),
) -> ProfileResponse:
    try:
        updated = await firebase.update_profile_name(profile_id, body.name)
    except FirestoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return ProfileResponse(profile_id=updated["profile_id"], name=updated["name"])


@router.get("/{profile_id}/workspace", response_model=WorkspaceResponse)
async def get_workspace(
    profile_id: str,
    profile: dict = Depends(require_owned_profile),
) -> WorkspaceResponse:
    try:
        payload = await care_memory.workspace_for_profile(profile)
    except Mem0Error as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return WorkspaceResponse.model_validate(payload)
