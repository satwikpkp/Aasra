"""Phase 3 care workspace: structured memories, OCR extract-without-save."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from services.care_memory import format_memory_text, parse_memory_text


def _bearer(token: str = "id-token") -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _owned_profile() -> dict:
    return {"profile_id": "p1", "name": "Alex", "admin_uid": "user-1"}


def test_parse_structured_memory_envelope() -> None:
    raw = format_memory_text(
        "Takes inhaler at 2pm",
        category="medication",
        source="Parent",
        verified_by="Sam",
        important=True,
    )
    parsed = parse_memory_text(raw)
    assert parsed["text"] == "Takes inhaler at 2pm"
    assert parsed["category"] == "medication"
    assert parsed["source"] == "Parent"
    assert parsed["verified_by"] == "Sam"
    assert parsed["important"] is True
    assert parsed["kind"] == "saved_fact"


def test_parse_legacy_plain_memory() -> None:
    parsed = parse_memory_text("Peanut allergy")
    assert parsed["text"] == "Peanut allergy"
    assert parsed["category"] == "note"
    assert parsed["important"] is False


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.memory.care_memory.remember_for_profile", new_callable=AsyncMock)
def test_remember_accepts_structured_fields(mock_remember, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    response = client.post(
        "/profiles/p1/remember",
        json={
            "text": "Takes inhaler at 2pm",
            "category": "medication",
            "source": "Parent",
            "verified_by": "Sam",
            "important": True,
        },
        headers=_bearer(),
    )
    assert response.status_code == 200
    mock_remember.assert_awaited_once()
    kwargs = mock_remember.await_args.kwargs
    assert kwargs["category"] == "medication"
    assert kwargs["source"] == "Parent"
    assert kwargs["important"] is True


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.memory.care_memory.list_memories_for_profile", new_callable=AsyncMock)
def test_list_memories_requires_owner(mock_list, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    mock_list.return_value = [
        {
            "memory_id": "m1",
            "text": "Takes inhaler at 2pm",
            "category": "medication",
            "source": "Parent",
            "verified_by": None,
            "important": True,
            "kind": "saved_fact",
            "created_at": None,
            "updated_at": None,
        }
    ]
    response = client.get("/profiles/p1/memories", headers=_bearer())
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["text"] == "Takes inhaler at 2pm"
    assert payload["items"][0]["kind"] == "saved_fact"


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="intruder")
def test_list_memories_rejects_other_uid(_verify, mock_get, client) -> None:
    mock_get.return_value = {
        "profile_id": "p1",
        "name": "Alex",
        "admin_uid": "owner",
    }
    response = client.get("/profiles/p1/memories", headers=_bearer())
    assert response.status_code == 404


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.memory.care_memory.update_memory_for_profile", new_callable=AsyncMock)
def test_update_memory_passes_fields(mock_update, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    response = client.put(
        "/profiles/p1/memories/m1",
        json={"text": "Updated inhaler time", "category": "medication", "important": True},
        headers=_bearer(),
    )
    assert response.status_code == 200
    mock_update.assert_awaited_once()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.profiles.care_memory.workspace_for_profile", new_callable=AsyncMock)
def test_workspace_summary(mock_workspace, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    mock_workspace.return_value = {
        "profile_id": "p1",
        "name": "Alex",
        "care_status": "active",
        "care_status_label": "Care facts on file",
        "key_needs": ["Takes inhaler at 2pm"],
        "last_updated_at": "2026-09-06T00:00:00+00:00",
        "memory_count": 1,
    }
    response = client.get("/profiles/p1/workspace", headers=_bearer())
    assert response.status_code == 200
    assert response.json()["key_needs"] == ["Takes inhaler at 2pm"]


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.upload.ocr_service.extract_and_clean", new_callable=AsyncMock)
@patch("routes.upload.care_memory.remember_for_profile", new_callable=AsyncMock)
@patch("routes.upload.record_upload", new_callable=AsyncMock)
def test_extract_does_not_save_memory(mock_record, mock_remember, mock_ocr, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    mock_ocr.return_value = "Allergic to peanuts"
    response = client.post(
        "/profiles/p1/upload/extract",
        files={"file": ("note.pdf", b"%PDF-fake", "application/pdf")},
        headers=_bearer(),
    )
    assert response.status_code == 200
    body = response.json()
    assert body["text"] == "Allergic to peanuts"
    assert "not a verified" in body["message"].lower()
    mock_remember.assert_not_called()

@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.upload.get_upload", new_callable=AsyncMock)
def test_get_upload_details(mock_get_upload, _verify, mock_get_profile, client) -> None:
    mock_get_profile.return_value = _owned_profile()
    mock_get_upload.return_value = {
        "upload_id": "u123",
        "filename": "test.pdf",
        "content_type": "application/pdf",
        "extracted_chars": 100,
        "text": "Some extracted text",
        "created_at": "2026-01-01T00:00:00Z"
    }
    
    response = client.get("/profiles/p1/uploads/u123", headers=_bearer())
    assert response.status_code == 200
    assert response.json()["text"] == "Some extracted text"
    
    mock_get_upload.return_value = None
    response = client.get("/profiles/p1/uploads/u999", headers=_bearer())
    assert response.status_code == 404
