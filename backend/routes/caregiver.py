from fastapi import APIRouter, Header, HTTPException, Query

from models.schemas import (
    CaregiverSessionRequest,
    CaregiverSessionResponse,
    ChatRequest,
    ChatResponse,
    ChatSuggestionsResponse,
    EmergencyCardResponse,
    HandoverResponse,
)
from services import care_memory, firebase
from services.caregiver_access import MISSING_TOKEN, public_caregiver_error
from services.mem0 import Mem0Error
from services.firebase import FirestoreError
from services.groq import GroqError

router = APIRouter(prefix="/caregiver", tags=["caregiver"])


def _caregiver_unauthorized(exc: FirestoreError) -> HTTPException:
    return HTTPException(status_code=401, detail=public_caregiver_error(str(exc)))


async def _profile_from_session(
    x_caregiver_token: str | None,
    x_caregiver_session: str | None,
) -> str:
    if not x_caregiver_token:
        raise HTTPException(status_code=401, detail=MISSING_TOKEN)
    try:
        link = await firebase.validate_caregiver_session(
            x_caregiver_token, x_caregiver_session
        )
    except FirestoreError as exc:
        raise _caregiver_unauthorized(exc) from exc
    return link["profile_id"]


@router.post("/session", response_model=CaregiverSessionResponse)
async def start_session(
    body: CaregiverSessionRequest,
    x_caregiver_token: str | None = Header(default=None),
) -> CaregiverSessionResponse:
    if not x_caregiver_token:
        raise HTTPException(status_code=401, detail=MISSING_TOKEN)
    try:
        link = await firebase.start_caregiver_session(
            x_caregiver_token, body.caregiver_name
        )
    except FirestoreError as exc:
        raise _caregiver_unauthorized(exc) from exc
    return CaregiverSessionResponse(
        ok="true",
        caregiver_name=link["caregiver_name"] or body.caregiver_name,
        session_token=link["session_token"],
    )


@router.get("/handover", response_model=HandoverResponse)
async def caregiver_handover(
    refresh: bool = Query(False),
    x_caregiver_token: str | None = Header(default=None),
    x_caregiver_session: str | None = Header(default=None),
) -> HandoverResponse:
    profile_id = await _profile_from_session(x_caregiver_token, x_caregiver_session)
    try:
        payload = await care_memory.generate_handover(profile_id, refresh=refresh)
    except Mem0Error as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return HandoverResponse.model_validate(payload)


@router.get("/chat/suggestions", response_model=ChatSuggestionsResponse)
async def caregiver_chat_suggestions(
    x_caregiver_token: str | None = Header(default=None),
    x_caregiver_session: str | None = Header(default=None),
) -> ChatSuggestionsResponse:
    profile_id = await _profile_from_session(x_caregiver_token, x_caregiver_session)
    try:
        suggestions = await care_memory.suggest_questions(profile_id)
    except Mem0Error as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return ChatSuggestionsResponse(suggestions=suggestions)


@router.post("/chat", response_model=ChatResponse)
async def caregiver_chat(
    body: ChatRequest,
    x_caregiver_token: str | None = Header(default=None),
    x_caregiver_session: str | None = Header(default=None),
) -> ChatResponse:
    profile_id = await _profile_from_session(x_caregiver_token, x_caregiver_session)
    try:
        profile = await firebase.get_profile(profile_id)
        result = await care_memory.answer_question(
            profile_id, body.question, (profile or {}).get("name")
        )
    except FirestoreError as exc:
        raise HTTPException(status_code=503, detail="Could not load the care profile.") from exc
    except (Mem0Error, GroqError) as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return ChatResponse.model_validate(result)


@router.get("/emergency", response_model=EmergencyCardResponse)
async def caregiver_emergency(
    x_caregiver_token: str | None = Header(default=None),
    x_caregiver_session: str | None = Header(default=None),
) -> EmergencyCardResponse:
    profile_id = await _profile_from_session(x_caregiver_token, x_caregiver_session)
    try:
        payload = await care_memory.get_emergency_card_payload(profile_id)
    except FirestoreError as exc:
        raise HTTPException(status_code=503, detail="Could not load emergency card.") from exc
    return EmergencyCardResponse.model_validate(payload)
