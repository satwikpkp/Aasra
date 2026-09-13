from fastapi import APIRouter, Depends, Header, HTTPException

from deps.profile_auth import require_owned_profile
from models.schemas import (
    MemoryItem,
    MemoryListResponse,
    RememberResponse,
    RememberTextRequest,
    UpdateMemoryRequest,
)
from services import care_memory
from services.idempotency import IdempotencyConflict, run_idempotent
from services.mem0 import Mem0Error
from services.ops_log import log_event

router = APIRouter(prefix="/profiles/{profile_id}", tags=["memory"])


@router.post("/remember", response_model=RememberResponse)
async def remember_text(
    profile_id: str,
    body: RememberTextRequest,
    _profile: dict = Depends(require_owned_profile),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> RememberResponse:
    async def _run() -> RememberResponse:
        try:
            await care_memory.remember_for_profile(
                profile_id,
                body.text,
                category=body.category,
                source=body.source,
                verified_by=body.verified_by,
                important=body.important,
            )
        except Mem0Error as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        log_event("remember_saved", profile_id=profile_id, chars=len(body.text))
        return RememberResponse()

    try:
        result, replayed = await run_idempotent("remember", profile_id, idempotency_key, _run)
    except IdempotencyConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if replayed:
        log_event("remember_replayed", profile_id=profile_id)
        return result.model_copy(update={"replayed": True})
    return result


@router.get("/memories", response_model=MemoryListResponse)
async def list_memories(
    profile_id: str,
    _profile: dict = Depends(require_owned_profile),
) -> MemoryListResponse:
    try:
        items = await care_memory.list_memories_for_profile(profile_id)
    except Mem0Error as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return MemoryListResponse(items=[MemoryItem.model_validate(item) for item in items])


@router.put("/memories/{memory_id}", response_model=RememberResponse)
async def update_memory(
    profile_id: str,
    memory_id: str,
    body: UpdateMemoryRequest,
    _profile: dict = Depends(require_owned_profile),
) -> RememberResponse:
    try:
        await care_memory.update_memory_for_profile(
            profile_id,
            memory_id,
            body.text,
            category=body.category,
            source=body.source,
            verified_by=body.verified_by,
            important=body.important,
        )
    except Mem0Error as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return RememberResponse(message="Updated care memory.")
