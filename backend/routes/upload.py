"""
Upload route — accepts a PDF or image file, runs OCR + Groq cleanup,
then saves the extracted text to Mem0 care memory.

The original file is NOT stored to Firebase Storage (out of scope for the
demo — Storage SDK adds setup overhead). What IS stored:
  - The extracted (cleaned) text in Mem0 under the profile's user_id,
    and only after review on the extract+save path
  - Upload history is not persisted in Firestore (deferred)

If OCR fails the error is logged without document text and returned so the
UI can surface a processing-failed state.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, Header, HTTPException, UploadFile
from pydantic import BaseModel

from deps.profile_auth import require_owned_profile
from services import care_memory
from services import ocr as ocr_service
from services.idempotency import IdempotencyConflict, run_idempotent
from services.ocr import OCRError
from services.mem0 import Mem0Error
from services.ops_log import log_event
from services.firebase import record_upload, list_uploads, get_upload

router = APIRouter(prefix="/profiles/{profile_id}", tags=["upload"])

ALLOWED_TYPES = {
    "application/pdf",
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/heic",
}
MAX_BYTES = 20 * 1024 * 1024  # 20 MB


class UploadResponse(BaseModel):
    ok: bool
    message: str
    ocr_chars: int = 0
    replayed: bool = False


class ExtractResponse(BaseModel):
    text: str
    filename: str
    ocr_chars: int = 0
    message: str = (
        "Review and correct this text before saving. "
        "OCR output is not a verified care fact."
    )


@router.post("/upload/extract", response_model=ExtractResponse)
async def extract_medical_record(
    profile_id: str,
    file: UploadFile = File(...),
    _profile: dict = Depends(require_owned_profile),
) -> ExtractResponse:
    content_type = file.content_type or ""
    filename = file.filename or "upload"
    if content_type not in ALLOWED_TYPES and not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file type: {content_type}. Upload a PDF or image.",
        )

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Empty file.")
    if len(file_bytes) > MAX_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File too large ({len(file_bytes) // 1024 // 1024} MB). Maximum is 20 MB.",
        )

    try:
        cleaned_text = await ocr_service.extract_and_clean(file_bytes, content_type, filename)
    except OCRError as exc:
        log_event("ocr_extract_failed", profile_id=profile_id, bytes=len(file_bytes))
        raise HTTPException(
            status_code=422,
            detail=f"Could not extract text from document: {exc}",
        ) from exc

    log_event("ocr_extract_ok", profile_id=profile_id, chars=len(cleaned_text))
    await record_upload(profile_id, filename, content_type, len(cleaned_text), text=cleaned_text)
    
    return ExtractResponse(
        text=cleaned_text,
        filename=filename,
        ocr_chars=len(cleaned_text),
    )


@router.post("/upload", response_model=UploadResponse)
async def upload_medical_record(
    profile_id: str,
    file: UploadFile = File(...),
    _profile: dict = Depends(require_owned_profile),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> UploadResponse:
    # ── Validation ──────────────────────────────────────────────────────────
    content_type = file.content_type or ""
    filename = file.filename or "upload"
    if content_type not in ALLOWED_TYPES and not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file type: {content_type}. Upload a PDF or image.",
        )

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Empty file.")
    if len(file_bytes) > MAX_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File too large ({len(file_bytes) // 1024 // 1024} MB). Maximum is 20 MB.",
        )

    async def _run() -> UploadResponse:
        try:
            cleaned_text = await ocr_service.extract_and_clean(file_bytes, content_type, filename)
        except OCRError as exc:
            log_event("ocr_upload_failed", profile_id=profile_id, bytes=len(file_bytes))
            raise HTTPException(
                status_code=422,
                detail=f"Could not extract text from document: {exc}",
            ) from exc

        try:
            await care_memory.remember_for_profile(
                profile_id,
                cleaned_text,
                category="note",
                source=f"OCR: {filename} (not reviewed)",
            )
        except Mem0Error as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

        log_event("ocr_upload_saved", profile_id=profile_id, chars=len(cleaned_text))
        await record_upload(profile_id, filename, content_type, len(cleaned_text), text=cleaned_text)
        
        return UploadResponse(
            ok=True,
            message=(
                f"Document processed and saved to care memory "
                f"({len(cleaned_text)} characters extracted)."
            ),
            ocr_chars=len(cleaned_text),
        )

    try:
        result, replayed = await run_idempotent("upload", profile_id, idempotency_key, _run)
    except IdempotencyConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if replayed:
        log_event("ocr_upload_replayed", profile_id=profile_id)
        return result.model_copy(update={"replayed": True})
    return result


@router.get("/uploads")
async def get_upload_history(
    profile_id: str,
    _profile: dict = Depends(require_owned_profile),
) -> list[dict]:
    """Return the history of documents uploaded for this profile."""
    return await list_uploads(profile_id)

@router.get("/uploads/{upload_id}")
async def get_upload_details(
    profile_id: str,
    upload_id: str,
    _profile: dict = Depends(require_owned_profile),
) -> dict:
    """Return a specific upload record including extracted text."""
    record = await get_upload(profile_id, upload_id)
    if not record:
        raise HTTPException(status_code=404, detail="Upload not found.")
    return record
