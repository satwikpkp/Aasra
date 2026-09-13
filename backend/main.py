import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from config import cors_origin_list
from routes import care, caregiver, links, memory, profiles, upload, voice
from services.ops_log import log_event

logging.basicConfig(level=logging.INFO)

app = FastAPI(
    title="Aasra API",
    description="Backend for Aasra — AI-powered care memory for caregivers.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origin_list(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_context(request: Request, call_next):
    request_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
    started = time.perf_counter()
    response = await call_next(request)
    duration_ms = int((time.perf_counter() - started) * 1000)
    path = request.url.path
    log_event(
        "http_request",
        request_id=request_id,
        method=request.method,
        path=path,
        status=response.status_code,
        duration_ms=duration_ms,
    )
    response.headers["X-Request-Id"] = request_id
    return response

app.include_router(profiles.router)
app.include_router(memory.router)
app.include_router(voice.router)
app.include_router(care.router)
app.include_router(links.router)
app.include_router(caregiver.router)
app.include_router(upload.router)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
