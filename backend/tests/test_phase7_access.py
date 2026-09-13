"""Phase 7: caregiver access, expiry, revocation, owner vs caregiver permissions."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

from services.caregiver_access import (
    CARE_LINK_INVALID,
    evaluate_link,
    public_caregiver_error,
    session_has_expired,
    token_preview,
)
from services.firebase import AuthError, FirestoreError


def _bearer(token: str = "id-token") -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _owned() -> dict:
    return {"profile_id": "p1", "name": "Alex", "admin_uid": "user-1"}


def _caregiver_headers() -> dict[str, str]:
    return {
        "X-Caregiver-Token": "invite-token",
        "X-Caregiver-Session": "session-secret",
    }


def test_token_preview_masks_secret() -> None:
    preview = token_preview("abcdefghijklmnop")
    assert preview.startswith("abcd")
    assert "efghijklmn" not in preview
    assert preview.endswith("mnop")


def test_evaluate_link_expired_and_revoked() -> None:
    now = datetime(2026, 9, 6, tzinfo=timezone.utc)
    expired = {
        "status": "active",
        "expires_at": now - timedelta(minutes=1),
        "session_hash": None,
    }
    revoked = {"status": "revoked", "expires_at": now + timedelta(days=1)}
    active = {"status": "active", "expires_at": now + timedelta(days=1)}
    in_use = {
        "status": "active",
        "expires_at": now + timedelta(days=1),
        "session_hash": "abc",
    }
    assert evaluate_link(expired, now=now) == "expired"
    assert evaluate_link(revoked, now=now) == "revoked"
    assert evaluate_link(active, now=now) == "active"
    assert evaluate_link(in_use, now=now) == "in_use"


def test_session_expiry_uses_started_at() -> None:
    now = datetime(2026, 9, 6, 12, tzinfo=timezone.utc)
    assert session_has_expired(
        {"session_started_at": now - timedelta(hours=13)},
        now=now,
    )
    assert not session_has_expired(
        {"session_started_at": now - timedelta(hours=1)},
        now=now,
    )


def test_public_caregiver_error_hides_profile() -> None:
    assert public_caregiver_error("Invalid or revoked caregiver link.") == CARE_LINK_INVALID
    assert public_caregiver_error("Profile p1 not found") == CARE_LINK_INVALID
    assert "already in use" in public_caregiver_error(
        "This care link is already in use. Ask the parent to generate a new link."
    ).lower()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.links.firebase.create_caregiver_link", new_callable=AsyncMock)
def test_create_link_returns_token_once(mock_create, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned()
    mock_create.return_value = {
        "link_id": "link-1",
        "token": "plain-secret-token",
        "url": "careloop://c/plain-secret-token",
        "token_preview": "plai…oken",
        "status": "active",
        "caregiver_name": None,
        "locked_ip": None,
        "created_at": "2026-09-06T10:00:00+00:00",
        "expires_at": "2026-09-13T10:00:00+00:00",
        "last_used_at": None,
    }
    response = client.post("/profiles/p1/links", headers=_bearer())
    assert response.status_code == 200
    body = response.json()
    assert body["token"] == "plain-secret-token"
    assert body["created_at"]
    assert body["expires_at"]


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.links.firebase.list_caregiver_links", new_callable=AsyncMock)
def test_list_links_omits_raw_token(mock_list, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned()
    mock_list.return_value = [
        {
            "link_id": "link-1",
            "token": None,
            "url": None,
            "token_preview": "plai…oken",
            "status": "in_use",
            "caregiver_name": "Sam",
            "locked_ip": None,
            "created_at": "2026-09-06T10:00:00+00:00",
            "expires_at": "2026-09-13T10:00:00+00:00",
            "last_used_at": "2026-09-06T11:00:00+00:00",
        }
    ]
    response = client.get("/profiles/p1/links", headers=_bearer())
    assert response.status_code == 200
    body = response.json()[0]
    assert body["token"] is None
    assert body["url"] is None
    assert body["token_preview"] == "plai…oken"
    assert body["status"] == "in_use"
    assert body["last_used_at"]


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="intruder")
@patch("routes.links.firebase.list_caregiver_links", new_callable=AsyncMock)
def test_unauthorized_admin_cannot_list_links(mock_list, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned()
    response = client.get("/profiles/p1/links", headers=_bearer())
    assert response.status_code == 404
    mock_list.assert_not_called()


def test_admin_links_require_bearer(client) -> None:
    response = client.post("/profiles/p1/links")
    assert response.status_code == 401


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("routes.links.firebase.revoke_caregiver_link", new_callable=AsyncMock)
def test_owner_can_revoke_link(mock_revoke, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned()
    response = client.delete("/profiles/p1/links/link-1", headers=_bearer())
    assert response.status_code == 200
    mock_revoke.assert_awaited_once_with("p1", "link-1")


@patch("routes.caregiver.firebase.validate_caregiver_session", new_callable=AsyncMock)
@patch("routes.caregiver.care_memory.generate_handover", new_callable=AsyncMock)
def test_valid_caregiver_session_can_read_handover(mock_handover, mock_validate, client) -> None:
    mock_validate.return_value = {"profile_id": "p1", "link_id": "link-1"}
    mock_handover.return_value = {
        "summary": "Briefing",
        "current_status": "Stable",
        "watch_outs": [],
        "pending": [],
        "upcoming": [],
        "completed": [],
        "questions": [],
        "generated_at": "2026-09-06T12:00:00+00:00",
        "fallback": False,
        "has_facts": True,
    }
    response = client.get("/caregiver/handover", headers=_caregiver_headers())
    assert response.status_code == 200
    mock_validate.assert_awaited_once()


@patch("routes.caregiver.firebase.validate_caregiver_session", new_callable=AsyncMock)
def test_expired_caregiver_access_is_401(mock_validate, client) -> None:
    mock_validate.side_effect = FirestoreError(CARE_LINK_INVALID)
    response = client.get("/caregiver/handover", headers=_caregiver_headers())
    assert response.status_code == 401
    assert response.json()["detail"] == CARE_LINK_INVALID
    assert "p1" not in response.json()["detail"]


@patch("routes.caregiver.firebase.validate_caregiver_session", new_callable=AsyncMock)
def test_revoked_caregiver_access_is_generic_401(mock_validate, client) -> None:
    mock_validate.side_effect = FirestoreError("Link for profile p1 was revoked")
    response = client.get("/caregiver/emergency", headers=_caregiver_headers())
    assert response.status_code == 401
    assert response.json()["detail"] == CARE_LINK_INVALID
    assert "p1" not in response.json()["detail"]


@patch("routes.caregiver.firebase.validate_caregiver_session", new_callable=AsyncMock)
def test_wrong_session_secret_is_generic_401(mock_validate, client) -> None:
    mock_validate.side_effect = FirestoreError(CARE_LINK_INVALID)
    response = client.post(
        "/caregiver/chat",
        json={"question": "Any allergies?"},
        headers={
            "X-Caregiver-Token": "invite-token",
            "X-Caregiver-Session": "wrong-secret",
        },
    )
    assert response.status_code == 401
    assert response.json()["detail"] == CARE_LINK_INVALID


def test_caregiver_cannot_write_memory(client) -> None:
    response = client.post(
        "/profiles/p1/remember",
        json={"text": "secret fact"},
        headers=_caregiver_headers(),
    )
    assert response.status_code == 401


def test_caregiver_cannot_put_admin_emergency(client) -> None:
    response = client.put(
        "/profiles/p1/emergency",
        json={"content": "overwrite"},
        headers=_caregiver_headers(),
    )
    assert response.status_code == 401


def test_caregiver_cannot_put_caregiver_emergency(client) -> None:
    response = client.put("/caregiver/emergency", headers=_caregiver_headers())
    assert response.status_code == 405


@patch("deps.profile_auth.firebase.verify_id_token", side_effect=AuthError("Invalid or expired authentication token."))
def test_invalid_admin_token_cannot_revoke(_verify, client) -> None:
    response = client.delete("/profiles/p1/links/link-1", headers=_bearer("bad"))
    assert response.status_code == 401
