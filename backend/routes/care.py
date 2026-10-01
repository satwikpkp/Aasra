from fastapi import APIRouter, Depends, HTTPException, Query

from deps.profile_auth import require_owned_profile
from models.schemas import (
    ChatRequest,
    ChatResponse,
    ChatSuggestionsResponse,
    EmergencyCardResponse,
    HandoverResponse,
    SetEmergencyCardRequest,
)
from services import care_memory
from services.mem0 import Mem0Error
from services.firebase import FirestoreError
from services.groq import GroqError

router = APIRouter(prefix="/profiles/{profile_id}", tags=["care"])


@router.get("/chat/suggestions", response_model=ChatSuggestionsResponse)
async def chat_suggestions(
    profile_id: str,
    _profile: dict = Depends(require_owned_profile),
) -> ChatSuggestionsResponse:
    try:
        suggestions = await care_memory.suggest_questions(profile_id)
    except Mem0Error as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return ChatSuggestionsResponse(suggestions=suggestions)


@router.post("/chat", response_model=ChatResponse)
async def chat(
    profile_id: str,
    body: ChatRequest,
    _profile: dict = Depends(require_owned_profile),
) -> ChatResponse:
    try:
        result = await care_memory.answer_question(
            profile_id, body.question, _profile.get("name")
        )
    except (Mem0Error, GroqError) as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return ChatResponse.model_validate(result)


@router.get("/handover", response_model=HandoverResponse)
async def handover(
    profile_id: str,
    refresh: bool = Query(False),
    _profile: dict = Depends(require_owned_profile),
) -> HandoverResponse:
    try:
        payload = await care_memory.generate_handover(profile_id, refresh=refresh)
    except Mem0Error as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return HandoverResponse.model_validate(payload)


@router.get("/emergency", response_model=EmergencyCardResponse)
async def emergency(
    profile_id: str,
    _profile: dict = Depends(require_owned_profile),
) -> EmergencyCardResponse:
    try:
        payload = await care_memory.get_emergency_card_payload(profile_id)
    except FirestoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return EmergencyCardResponse.model_validate(payload)


@router.put("/emergency", response_model=EmergencyCardResponse)
async def set_emergency(
    profile_id: str,
    body: SetEmergencyCardRequest,
    _profile: dict = Depends(require_owned_profile),
) -> EmergencyCardResponse:
    """Parent-only: write (or overwrite) the emergency card."""
    try:
        payload = await care_memory.save_emergency_card(profile_id, body)
    except FirestoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return EmergencyCardResponse.model_validate(payload)
