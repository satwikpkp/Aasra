"""Phase 6 emergency card: structured fields, validation, authorization, freshness."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

from services.emergency_card import (
    STALE_AFTER_DAYS,
    build_emergency_payload,
    is_valid_phone,
    prepare_structured_save,
)


def _bearer(token: str = "id-token") -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _owned_profile() -> dict:
    return {"profile_id": "p1", "name": "Alex", "admin_uid": "user-1"}


def _structured_body() -> dict:
    return {
        "display_name": "Alex Rivera",
        "conditions": [{"name": "Asthma", "detail": "Keep inhaler accessible"}],
        "allergies": [{"name": "Peanuts", "detail": "EpiPen in blue bag"}],
        "medications": [{"name": "Salbutamol inhaler", "detail": "2 puffs before exercise"}],
        "contacts": [
            {"name": "Mum", "phone": "07700 900000", "relationship": "Parent"},
        ],
        "notes": "Stay calm and call the parent first.",
    }


def test_phone_validation_requires_digits() -> None:
    assert is_valid_phone("07700 900000")
    assert is_valid_phone("+44 7700 900000")
    assert not is_valid_phone("call mum")
    assert not is_valid_phone("123")


def test_empty_card_is_empty_status() -> None:
    payload = build_emergency_payload(profile_name="Alex", content="", stored=None)
    assert payload["content"] == ""
    assert payload["verification_status"] == "empty"
    assert payload["structured"] is False
    assert "allergies" in payload["missing_fields"]


def test_legacy_text_is_not_verified() -> None:
    payload = build_emergency_payload(
        profile_name="Alex",
        content="Allergies: peanuts",
        stored=None,
    )
    assert payload["content"] == "Allergies: peanuts"
    assert payload["verification_status"] == "incomplete"
    assert payload["structured"] is False
    assert payload["notes"] == "Allergies: peanuts"


def test_complete_structured_card_is_verified() -> None:
    _, stored = prepare_structured_save(
        display_name="Alex",
        conditions=[],
        allergies=[{"name": "None known", "detail": ""}],
        medications=[{"name": "None known", "detail": ""}],
        contacts=[{"name": "Mum", "phone": "07700900000", "relationship": "Parent"}],
        notes="",
        verified_at="2026-09-06T10:00:00+00:00",
    )
    payload = build_emergency_payload(
        profile_name="Alex",
        content="",
        stored=stored,
        now=datetime(2026, 9, 6, 12, tzinfo=timezone.utc),
    )
    assert payload["verification_status"] == "verified"
    assert payload["structured"] is True
    assert payload["missing_fields"] == []
    assert "Alex" in payload["content"]
    assert "07700900000" in payload["content"]


def test_old_verified_card_is_stale() -> None:
    old = datetime(2026, 1, 1, tzinfo=timezone.utc)
    _, stored = prepare_structured_save(
        display_name="Alex",
        conditions=[],
        allergies=[{"name": "Peanuts", "detail": ""}],
        medications=[{"name": "Inhaler", "detail": ""}],
        contacts=[{"name": "Dad", "phone": "01234567890", "relationship": ""}],
        notes="",
        verified_at=old.isoformat(),
    )
    payload = build_emergency_payload(
        profile_name="Alex",
        content="",
        stored=stored,
        now=old + timedelta(days=STALE_AFTER_DAYS + 1),
    )
    assert payload["verification_status"] == "stale"


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_get_emergency_requires_owner(_verify, mock_get, client) -> None:
    mock_get.return_value = {"profile_id": "p1", "name": "Alex", "admin_uid": "other"}
    response = client.get("/profiles/p1/emergency", headers=_bearer())
    assert response.status_code == 404


def test_get_emergency_requires_bearer(client) -> None:
    response = client.get("/profiles/p1/emergency")
    assert response.status_code == 401


def test_put_emergency_requires_bearer(client) -> None:
    response = client.put("/profiles/p1/emergency", json={"content": "Allergies: peanuts"})
    assert response.status_code == 401


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="intruder")
def test_put_emergency_rejects_other_uid(_verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    response = client.put(
        "/profiles/p1/emergency",
        json=_structured_body(),
        headers=_bearer(),
    )
    assert response.status_code == 404


@patch("services.care_memory.firebase.get_emergency_card_record", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_get_legacy_emergency_keeps_content(_verify, mock_get, mock_record, client) -> None:
    mock_get.return_value = _owned_profile()
    mock_record.return_value = {
        "profile_name": "Alex",
        "emergency_card": "Allergies: peanuts",
        "emergency_card_data": None,
    }
    response = client.get("/profiles/p1/emergency", headers=_bearer())
    assert response.status_code == 200
    body = response.json()
    assert body["content"] == "Allergies: peanuts"
    assert body["verification_status"] == "incomplete"


@patch("services.care_memory.firebase.set_emergency_card_record", new_callable=AsyncMock)
@patch("services.care_memory.firebase.get_emergency_card_record", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_put_legacy_content_still_works(_verify, mock_get, mock_record, mock_set, client) -> None:
    mock_get.return_value = _owned_profile()
    stored = {"profile_name": "Alex", "emergency_card": "", "emergency_card_data": None}

    def after_save(_profile_id, content, data):
        stored["emergency_card"] = content
        stored["emergency_card_data"] = data

    mock_record.side_effect = lambda _profile_id: dict(stored)
    mock_set.side_effect = after_save

    response = client.put(
        "/profiles/p1/emergency",
        json={"content": "Allergies: peanuts\nMum: 07700 900000"},
        headers=_bearer(),
    )
    assert response.status_code == 200
    body = response.json()
    assert "peanuts" in body["content"]
    assert body["structured"] is True
    assert body["verification_status"] == "incomplete"
    mock_set.assert_called_once()


@patch("services.care_memory.firebase.set_emergency_card_record", new_callable=AsyncMock)
@patch("services.care_memory.firebase.get_emergency_card_record", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_put_structured_emergency_returns_sections(_verify, mock_get, mock_record, mock_set, client) -> None:
    mock_get.return_value = _owned_profile()
    stored = {"profile_name": "Alex", "emergency_card": "", "emergency_card_data": None}

    def after_save(_profile_id, content, data):
        stored["emergency_card"] = content
        stored["emergency_card_data"] = data

    mock_record.side_effect = lambda _profile_id: dict(stored)
    mock_set.side_effect = after_save

    response = client.put(
        "/profiles/p1/emergency",
        json=_structured_body(),
        headers=_bearer(),
    )
    assert response.status_code == 200
    body = response.json()
    assert body["display_name"] == "Alex Rivera"
    assert body["allergies"][0]["name"] == "Peanuts"
    assert body["medications"][0]["name"] == "Salbutamol inhaler"
    assert body["contacts"][0]["phone"] == "07700 900000"
    assert body["verification_status"] == "verified"
    assert body["content"]


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_put_rejects_invalid_phone(_verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    body = _structured_body()
    body["contacts"] = [{"name": "Mum", "phone": "abc", "relationship": "Parent"}]
    response = client.put("/profiles/p1/emergency", json=body, headers=_bearer())
    assert response.status_code == 422


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_put_rejects_missing_allergy_entries(_verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    body = _structured_body()
    body["allergies"] = []
    response = client.put("/profiles/p1/emergency", json=body, headers=_bearer())
    assert response.status_code == 422


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_put_rejects_empty_medication_name(_verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    body = _structured_body()
    body["medications"] = [{"name": "   ", "detail": "2 puffs"}]
    response = client.put("/profiles/p1/emergency", json=body, headers=_bearer())
    assert response.status_code == 422


@patch("routes.caregiver.care_memory.get_emergency_card_payload", new_callable=AsyncMock)
@patch("routes.caregiver.firebase.validate_caregiver_session", new_callable=AsyncMock)
def test_caregiver_get_emergency_with_session(mock_validate, mock_payload, client) -> None:
    mock_validate.return_value = {"profile_id": "p1"}
    mock_payload.return_value = build_emergency_payload(
        profile_name="Alex",
        content="Allergies: peanuts",
        stored=None,
    )
    response = client.get(
        "/caregiver/emergency",
        headers={
            "X-Caregiver-Token": "invite-token",
            "X-Caregiver-Session": "shift-secret",
        },
    )
    assert response.status_code == 200
    assert response.json()["content"] == "Allergies: peanuts"


def test_caregiver_cannot_put_emergency(client) -> None:
    response = client.put(
        "/caregiver/emergency",
        json=_structured_body(),
        headers={
            "X-Caregiver-Token": "invite-token",
            "X-Caregiver-Session": "shift-secret",
        },
    )
    assert response.status_code == 405
