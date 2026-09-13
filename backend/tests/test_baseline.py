"""Phase 0.5 baseline: verified Firebase auth, CORS allowlist, caregiver sessions."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from config import cors_origin_list, mem0_user_id
from services.firebase import AuthError


def _bearer(token: str = "id-token") -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health(client) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_create_profile_requires_bearer_token(client) -> None:
    response = client.post("/profiles", json={"name": "Alex"})
    assert response.status_code == 401
    assert "Bearer" in response.json()["detail"]


def test_uid_header_alone_is_rejected(client) -> None:
    response = client.post(
        "/profiles",
        json={"name": "Alex"},
        headers={"X-Firebase-UID": "stolen-uid"},
    )
    assert response.status_code == 401


def test_get_my_profile_requires_bearer_token(client) -> None:
    response = client.get("/profiles/mine")
    assert response.status_code == 401


def test_remember_requires_bearer_token(client) -> None:
    response = client.post("/profiles/p1/remember", json={"text": "peanut allergy"})
    assert response.status_code == 401


@patch("deps.profile_auth.firebase.verify_id_token", side_effect=AuthError("Invalid or expired authentication token."))
def test_invalid_id_token_is_401(_verify, client) -> None:
    response = client.get("/profiles/mine", headers=_bearer("bad"))
    assert response.status_code == 401


@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_create_profile_rejects_empty_name(_verify, client) -> None:
    response = client.post(
        "/profiles",
        json={"name": ""},
        headers=_bearer(),
    )
    assert response.status_code == 422


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_remember_rejects_empty_text(_verify, mock_get, client) -> None:
    mock_get.return_value = {
        "profile_id": "p1",
        "name": "Alex",
        "admin_uid": "user-1",
    }
    response = client.post(
        "/profiles/p1/remember",
        json={"text": ""},
        headers=_bearer(),
    )
    assert response.status_code == 422


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="intruder")
def test_owned_profile_rejects_other_uid(_verify, mock_get, client) -> None:
    mock_get.return_value = {
        "profile_id": "p1",
        "name": "Alex",
        "admin_uid": "owner",
    }
    response = client.post(
        "/profiles/p1/remember",
        json={"text": "takes inhaler at 2pm"},
        headers=_bearer(),
    )
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


@patch("deps.profile_auth.firebase.assign_admin_uid", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_unowned_profile_is_not_claimed(_verify, mock_get, mock_assign, client) -> None:
    mock_get.return_value = {
        "profile_id": "p1",
        "name": "Alex",
        "admin_uid": None,
    }
    response = client.get("/profiles/p1", headers=_bearer())
    assert response.status_code == 404
    mock_assign.assert_not_called()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_missing_profile_is_404(_verify, mock_get, client) -> None:
    mock_get.return_value = None
    response = client.get("/profiles/missing", headers=_bearer())
    assert response.status_code == 404


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_chat_rejects_empty_question(_verify, mock_get, client) -> None:
    mock_get.return_value = {
        "profile_id": "p1",
        "name": "Alex",
        "admin_uid": "user-1",
    }
    response = client.post(
        "/profiles/p1/chat",
        json={"question": ""},
        headers=_bearer(),
    )
    assert response.status_code == 422


def test_caregiver_handover_requires_token(client) -> None:
    response = client.get("/caregiver/handover")
    assert response.status_code == 401
    assert "token" in response.json()["detail"].lower()


def test_caregiver_chat_requires_token(client) -> None:
    response = client.post("/caregiver/chat", json={"question": "Any allergies?"})
    assert response.status_code == 401


def test_caregiver_emergency_requires_token(client) -> None:
    response = client.get("/caregiver/emergency")
    assert response.status_code == 401


def test_caregiver_session_requires_token(client) -> None:
    response = client.post("/caregiver/session", json={"caregiver_name": "Sam"})
    assert response.status_code == 401


@patch("routes.caregiver.firebase.validate_caregiver_session", new_callable=AsyncMock)
def test_revoked_caregiver_token_is_401(mock_validate, client) -> None:
    from services.firebase import FirestoreError

    mock_validate.side_effect = FirestoreError("Invalid or revoked caregiver link.")
    response = client.get(
        "/caregiver/handover",
        headers={
            "X-Caregiver-Token": "revoked-token",
            "X-Caregiver-Session": "session-secret",
        },
    )
    assert response.status_code == 401


@patch("routes.caregiver.firebase.validate_caregiver_session", new_callable=AsyncMock)
def test_caregiver_access_ignores_forwarded_for_ip(mock_validate, client) -> None:
    from services.firebase import FirestoreError

    mock_validate.side_effect = FirestoreError("Missing caregiver session.")
    response = client.get(
        "/caregiver/handover",
        headers={
            "X-Caregiver-Token": "invite-token",
            "X-Forwarded-For": "203.0.113.9",
        },
    )
    assert response.status_code == 401
    assert "session" in response.json()["detail"].lower()
    mock_validate.assert_called_once()
    args, _kwargs = mock_validate.call_args
    assert args[0] == "invite-token"
    assert args[1] is None


@patch("routes.caregiver.firebase.start_caregiver_session", new_callable=AsyncMock)
def test_caregiver_session_returns_session_token(mock_start, client) -> None:
    mock_start.return_value = {
        "link_id": "link-1",
        "caregiver_name": "Sam",
        "session_token": "shift-secret",
    }
    response = client.post(
        "/caregiver/session",
        json={"caregiver_name": "Sam"},
        headers={"X-Caregiver-Token": "invite-token"},
    )
    assert response.status_code == 200
    assert response.json()["session_token"] == "shift-secret"


@patch("routes.caregiver.firebase.start_caregiver_session", new_callable=AsyncMock)
def test_second_caregiver_session_is_rejected(mock_start, client) -> None:
    from services.firebase import FirestoreError

    mock_start.side_effect = FirestoreError(
        "This care link is already in use. Ask the parent to generate a new link."
    )
    response = client.post(
        "/caregiver/session",
        json={"caregiver_name": "Other"},
        headers={"X-Caregiver-Token": "invite-token"},
    )
    assert response.status_code == 401


def test_cors_unknown_origin_is_not_reflected(client) -> None:
    response = client.get("/health", headers={"Origin": "http://evil.example"})
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") not in (
        "*",
        "http://evil.example",
    )


def test_cors_allows_configured_localhost(client) -> None:
    origin = "http://localhost:8081"
    assert origin in cors_origin_list()
    response = client.get("/health", headers={"Origin": origin})
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == origin


def test_cors_allows_expo_web_8083(client) -> None:
    origin = "http://localhost:8083"
    assert origin in cors_origin_list()
    response = client.options(
        "/profiles",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )
    assert response.status_code in {200, 204}
    assert response.headers.get("access-control-allow-origin") == origin


def test_cors_origin_list_parses_and_trims() -> None:
    assert cors_origin_list(" http://a.example ,http://b.example, ") == [
        "http://a.example",
        "http://b.example",
    ]


def test_mem0_user_id_scopes_to_profile() -> None:
    assert mem0_user_id("abc123") == "profile_abc123"
