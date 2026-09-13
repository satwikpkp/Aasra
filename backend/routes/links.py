from fastapi import APIRouter, Depends, HTTPException

from deps.profile_auth import require_owned_profile
from models.schemas import CaregiverLinkResponse
from services import firebase
from services.firebase import FirestoreError

router = APIRouter(prefix="/profiles/{profile_id}/links", tags=["links"])


def _to_response(link: dict) -> CaregiverLinkResponse:
    return CaregiverLinkResponse.model_validate(link)


@router.post("", response_model=CaregiverLinkResponse)
async def create_link(
    profile_id: str,
    _profile: dict = Depends(require_owned_profile),
) -> CaregiverLinkResponse:
    try:
        link = await firebase.create_caregiver_link(profile_id)
    except FirestoreError as exc:
        if "not found" in str(exc).lower():
            raise HTTPException(status_code=404, detail="Profile not found.") from exc
        raise HTTPException(status_code=503, detail="Could not create caregiver access.") from exc
    return _to_response(link)


@router.get("", response_model=list[CaregiverLinkResponse])
async def list_links(
    profile_id: str,
    _profile: dict = Depends(require_owned_profile),
) -> list[CaregiverLinkResponse]:
    try:
        links = await firebase.list_caregiver_links(profile_id)
    except FirestoreError as exc:
        raise HTTPException(status_code=503, detail="Could not load caregiver access.") from exc
    return [_to_response(link) for link in links]


@router.delete("/{link_id}")
async def revoke_link(
    profile_id: str,
    link_id: str,
    _profile: dict = Depends(require_owned_profile),
) -> dict[str, bool]:
    try:
        await firebase.revoke_caregiver_link(profile_id, link_id)
    except FirestoreError as exc:
        raise HTTPException(status_code=404, detail="Caregiver access not found.") from exc
    return {"ok": True}
