from fastapi import APIRouter, Depends, File, Header, HTTPException, UploadFile

from deps.profile_auth import require_owned_profile
from models.schemas import RememberResponse, TranscribeResponse
from services import care_memory, groq
from services.idempotency import IdempotencyConflict, run_idempotent
from services.mem0 import Mem0Error
from services.groq import GroqError
from services.ops_log import log_event

router = APIRouter(prefix="/profiles/{profile_id}", tags=["voice"])


@router.post("/voice", response_model=RememberResponse)
async def ingest_voice(
    profile_id: str,
    audio: UploadFile = File(...),
    _profile: dict = Depends(require_owned_profile),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> RememberResponse:
    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio file.")

    filename = audio.filename or "recording.m4a"
    content_type = audio.content_type or "audio/m4a"

    async def _run() -> RememberResponse:
        try:
            text = await groq.transcribe_audio(audio_bytes, filename, content_type=content_type)
            await care_memory.remember_for_profile(profile_id, text)
        except GroqError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        except Mem0Error as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        log_event("voice_saved", profile_id=profile_id, bytes=len(audio_bytes))
        return RememberResponse(message="Voice note saved to care memory.")

    try:
        result, replayed = await run_idempotent("voice", profile_id, idempotency_key, _run)
    except IdempotencyConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if replayed:
        log_event("voice_replayed", profile_id=profile_id)
        return result.model_copy(update={"replayed": True})
    return result


@router.post("/transcribe", response_model=TranscribeResponse)
async def transcribe_voice(
    profile_id: str,
    audio: UploadFile = File(...),
    _profile: dict = Depends(require_owned_profile),
) -> TranscribeResponse:
    """Transcribe audio and return text without saving to memory."""
    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio file.")

    filename = audio.filename or "recording.m4a"
    content_type = audio.content_type or "audio/m4a"

    try:
        text = await groq.transcribe_audio(audio_bytes, filename, content_type=content_type)
    except GroqError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    log_event("voice_transcribed", profile_id=profile_id, bytes=len(audio_bytes), chars=len(text))
    return TranscribeResponse(text=text)
