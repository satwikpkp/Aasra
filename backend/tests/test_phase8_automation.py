"""Phase 8 automation: timeouts, idempotent writes, safe retries, no duplicate memory."""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from services.groq import GroqError, phrase_response
from services.mem0 import Mem0Error
from services.retry import retry_once


def _bearer(token: str = "id-token") -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _owned_profile() -> dict:
    return {"profile_id": "p1", "name": "Alex", "admin_uid": "user-1"}


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.memory.care_memory.remember_for_profile", new_callable=AsyncMock)
def test_remember_retry_with_same_key_does_not_duplicate(mock_remember, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    headers = {**_bearer(), "Idempotency-Key": "save-1"}
    first = client.post("/profiles/p1/remember", json={"text": "Takes inhaler at 2pm"}, headers=headers)
    second = client.post("/profiles/p1/remember", json={"text": "Takes inhaler at 2pm"}, headers=headers)
    assert first.status_code == 200
    assert second.status_code == 200
    assert second.json()["replayed"] is True
    mock_remember.assert_awaited_once()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.memory.care_memory.remember_for_profile", new_callable=AsyncMock)
def test_remember_without_key_writes_twice(mock_remember, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    client.post("/profiles/p1/remember", json={"text": "Takes inhaler at 2pm"}, headers=_bearer())
    client.post("/profiles/p1/remember", json={"text": "Takes inhaler at 2pm"}, headers=_bearer())
    assert mock_remember.await_count == 2


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.memory.care_memory.remember_for_profile", new_callable=AsyncMock)
def test_failed_remember_is_not_cached_for_retry(mock_remember, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    mock_remember.side_effect = [Mem0Error("provider down"), None]
    headers = {**_bearer(), "Idempotency-Key": "save-fail"}
    first = client.post("/profiles/p1/remember", json={"text": "Takes inhaler at 2pm"}, headers=headers)
    assert first.status_code == 502
    mock_remember.side_effect = None
    second = client.post("/profiles/p1/remember", json={"text": "Takes inhaler at 2pm"}, headers=headers)
    assert second.status_code == 200
    assert second.json().get("replayed") is False
    assert mock_remember.await_count == 2


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.upload.care_memory.remember_for_profile", new_callable=AsyncMock)
@patch("routes.upload.ocr_service.extract_and_clean", new_callable=AsyncMock)
@patch("routes.upload.record_upload", new_callable=AsyncMock)
def test_legacy_upload_retry_does_not_duplicate(mock_record, mock_ocr, mock_remember, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    mock_ocr.return_value = "Allergic to peanuts"
    headers = {**_bearer(), "Idempotency-Key": "upload-1"}
    files = {"file": ("note.pdf", b"%PDF-fake", "application/pdf")}
    first = client.post("/profiles/p1/upload", files=files, headers=headers)
    second = client.post(
        "/profiles/p1/upload",
        files={"file": ("note.pdf", b"%PDF-fake", "application/pdf")},
        headers=headers,
    )
    assert first.status_code == 200
    assert second.status_code == 200
    assert second.json()["replayed"] is True
    mock_remember.assert_awaited_once()
    mock_ocr.assert_awaited_once()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.voice.care_memory.remember_for_profile", new_callable=AsyncMock)
@patch("routes.voice.groq.transcribe_audio", new_callable=AsyncMock)
def test_voice_ingest_retry_does_not_duplicate(mock_transcribe, mock_remember, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    mock_transcribe.return_value = "Takes inhaler at 2pm"
    headers = {**_bearer(), "Idempotency-Key": "voice-1"}
    first = client.post(
        "/profiles/p1/voice",
        files={"audio": ("recording.m4a", b"audio-bytes", "audio/m4a")},
        headers=headers,
    )
    second = client.post(
        "/profiles/p1/voice",
        files={"audio": ("recording.m4a", b"audio-bytes", "audio/m4a")},
        headers=headers,
    )
    assert first.status_code == 200
    assert second.json()["replayed"] is True
    mock_remember.assert_awaited_once()
    mock_transcribe.assert_awaited_once()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.voice.care_memory.remember_for_profile", new_callable=AsyncMock)
@patch("routes.voice.groq.transcribe_audio", new_callable=AsyncMock)
def test_transcribe_does_not_save_memory(mock_transcribe, mock_remember, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    mock_transcribe.return_value = "Takes inhaler at 2pm"
    response = client.post(
        "/profiles/p1/transcribe",
        files={"audio": ("recording.m4a", b"audio-bytes", "audio/m4a")},
        headers=_bearer(),
    )
    assert response.status_code == 200
    assert response.json()["text"] == "Takes inhaler at 2pm"
    mock_remember.assert_not_called()


def test_health_sets_request_id(client) -> None:
    response = client.get("/health", headers={"X-Request-Id": "req-phase8"})
    assert response.status_code == 200
    assert response.headers.get("X-Request-Id") == "req-phase8"


def test_retry_once_retries_timeout_then_succeeds() -> None:
    calls = {"n": 0}

    async def flaky() -> str:
        calls["n"] += 1
        if calls["n"] == 1:
            raise httpx.TimeoutException("timeout")
        return "ok"

    with patch("services.retry.asyncio.sleep", new_callable=AsyncMock):
        assert asyncio.run(retry_once(flaky)) == "ok"
    assert calls["n"] == 2


def test_retry_once_does_not_retry_client_error() -> None:
    request = httpx.Request("POST", "https://example.test")
    response = httpx.Response(400, request=request)

    async def fail() -> str:
        raise httpx.HTTPStatusError("bad", request=request, response=response)

    with pytest.raises(httpx.HTTPStatusError):
        asyncio.run(retry_once(fail))


def test_phrase_response_retries_timeout_then_succeeds() -> None:
    class FakeResponse:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {"choices": [{"message": {"content": "  phrased  "}}]}

    class FakeClient:
        calls = 0

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def post(self, *args, **kwargs):
            type(self).calls += 1
            if type(self).calls == 1:
                raise httpx.TimeoutException("timeout")
            return FakeResponse()

    FakeClient.calls = 0
    with patch("services.retry.asyncio.sleep", new_callable=AsyncMock):
        with patch("services.groq.httpx.AsyncClient", return_value=FakeClient()):
            with patch("services.groq.settings") as groq_settings:
                groq_settings.groq_api_key = "test-key"
                groq_settings.groq_llm_model = "test-model"
                text = asyncio.run(phrase_response(system_prompt="s", user_prompt="u"))
    assert text == "phrased"
    assert FakeClient.calls == 2


def test_ops_log_omits_none_and_does_not_require_payload() -> None:
    from services.ops_log import log_event

    log_event("remember_saved", profile_id="p1", chars=12, secret=None)


def test_mem0_remember_does_not_use_retry_helper() -> None:
    import inspect
    from services import mem0

    source = inspect.getsource(mem0.remember_text)
    assert "retry_once" not in source


def test_concurrent_idempotent_requests_wait_for_first() -> None:
    from services.idempotency import run_idempotent, reset_idempotency_store
    reset_idempotency_store()

    calls = 0
    event = asyncio.Event()

    async def slow_op() -> str:
        nonlocal calls
        calls += 1
        await event.wait()
        return "done"

    async def _run():
        t1 = asyncio.create_task(run_idempotent("test", "p1", "key1", slow_op))
        t2 = asyncio.create_task(run_idempotent("test", "p1", "key1", slow_op))

        await asyncio.sleep(0.05)
        event.set()

        return await asyncio.gather(t1, t2)

    (res1, replayed1), (res2, replayed2) = asyncio.run(_run())

    assert calls == 1
    assert res1 == "done"
    assert res2 == "done"
    assert replayed1 is False
    assert replayed2 is True


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_idempotency_key_length_validation(_verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    long_key = "a" * 129
    headers = {**_bearer(), "Idempotency-Key": long_key}
    response = client.post("/profiles/p1/remember", json={"text": "Takes inhaler at 2pm"}, headers=headers)
    assert response.status_code == 409
    assert "too long" in response.json()["detail"].lower()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.memory.care_memory.remember_for_profile", new_callable=AsyncMock)
@patch("routes.memory.log_event")
def test_remember_ops_log_privacy(mock_log, mock_remember, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    client.post("/profiles/p1/remember", json={"text": "Takes inhaler at 2pm"}, headers=_bearer())

    mock_log.assert_called_with("remember_saved", profile_id="p1", chars=20)
    for call in mock_log.call_args_list:
        assert "Takes inhaler at 2pm" not in str(call)


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
@patch("services.firebase.get_handover_cache", new_callable=AsyncMock)
@patch("services.firebase.set_handover_cache", new_callable=AsyncMock)
@patch("services.care_memory.mem0.list_memories", new_callable=AsyncMock)
def test_handover_retry_deduplication(mock_memories, mock_set_cache, mock_get_cache, mock_phrase, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()

    mock_get_cache.return_value = ({}, 1, 2, "2026-09-06T00:00:00Z")
    mock_memories.return_value = [{"text": "Needs inhaler", "id": "m1"}]
    mock_phrase.return_value = "Briefing: Needs inhaler."

    res1 = client.get("/profiles/p1/handover", headers=_bearer())
    assert res1.status_code == 200
    mock_phrase.assert_awaited_once()

    mock_get_cache.return_value = (
        {
            "summary": "Briefing: Needs inhaler.",
            "watch_outs": [],
            "completed": [],
            "upcoming": [],
            "pending": [],
            "questions": [],
            "current_status": "ok",
            "what_changed": [],
            "has_facts": True
        },
        2, 2, "2026-09-06T00:01:00Z"
    )

    res2 = client.get("/profiles/p1/handover", headers=_bearer())
    assert res2.status_code == 200
    assert res2.json()["from_cache"] is True
    assert res2.json()["summary"] == "Briefing: Needs inhaler."

    assert mock_phrase.await_count == 1
