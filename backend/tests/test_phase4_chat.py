"""Phase 4 care assistant: grounded answers, sources, authorization, timeouts."""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from services.care_memory import suggestions_from_memories
from services.groq import GroqError, phrase_response


def _bearer(token: str = "id-token") -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _owned_profile() -> dict:
    return {"profile_id": "p1", "name": "Alex", "admin_uid": "user-1"}


def _memory_item(memory_id: str, text: str, category: str = "medication") -> dict:
    return {
        "id": memory_id,
        "memory": (
            f"CATEGORY: {category}\nSOURCE: Parent\nVERIFIED_BY: Sam\n"
            f"IMPORTANT: yes\nKIND: saved_fact\n---\n{text}"
        ),
    }


def test_suggestions_come_from_stored_categories_only() -> None:
    assert suggestions_from_memories([]) == []
    suggestions = suggestions_from_memories(
        [
            {"category": "medication", "text": "Inhaler at 2pm"},
            {"category": "routine", "text": "Nap after lunch"},
        ]
    )
    assert "What medications are listed?" in suggestions
    assert "What is the usual daily routine?" in suggestions
    assert "What if they start coughing?" not in suggestions


def test_allergy_suggestion_requires_allergy_text() -> None:
    suggestions = suggestions_from_memories(
        [{"category": "note", "text": "Severe peanut allergy"}]
    )
    assert suggestions[0] == "Are there any allergies on file?"


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.list_memories_for_profile", new_callable=AsyncMock)
@patch("services.care_memory.mem0.search_memories", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_empty_memory_does_not_invent_facts(
    mock_phrase, mock_search, mock_list, _verify, mock_get, client
) -> None:
    mock_get.return_value = _owned_profile()
    mock_search.return_value = []
    mock_list.return_value = []
    response = client.post(
        "/profiles/p1/chat",
        json={"question": "What time is the inhaler?"},
        headers=_bearer(),
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["grounding"] == "no_match"
    assert payload["sources"] == []
    assert "don't have that information" in payload["answer"].lower()
    assert "invent" in payload["answer"].lower()
    mock_phrase.assert_not_called()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.list_memories_for_profile", new_callable=AsyncMock)
@patch("services.care_memory.mem0.search_memories", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_unmatched_question_is_general_guidance_not_a_saved_fact(
    mock_phrase, mock_search, mock_list, _verify, mock_get, client
) -> None:
    mock_get.return_value = _owned_profile()
    mock_search.return_value = []
    mock_list.return_value = [
        {"memory_id": "m1", "text": "Takes inhaler at 2pm", "category": "medication"}
    ]
    response = client.post(
        "/profiles/p1/chat",
        json={"question": "What should I do if they have a fever?"},
        headers=_bearer(),
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["grounding"] == "general_guidance"
    assert payload["sources"] == []
    assert "not something stored" in payload["answer"].lower()
    assert "not from care memory" in (payload["why"] or "").lower()
    mock_phrase.assert_not_called()


@patch("routes.caregiver.firebase.validate_caregiver_session", new_callable=AsyncMock)
@patch("services.care_memory.list_memories_for_profile", new_callable=AsyncMock)
@patch("services.care_memory.mem0.search_memories", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_caregiver_unmatched_question_is_general_guidance(
    mock_phrase, mock_search, mock_list, mock_validate, client
) -> None:
    mock_validate.return_value = {"profile_id": "p1"}
    mock_search.return_value = []
    mock_list.return_value = [
        {"memory_id": "m1", "text": "Takes inhaler at 2pm", "category": "medication"}
    ]
    response = client.post(
        "/caregiver/chat",
        json={"question": "What should I do if they have a fever?"},
        headers={
            "X-Caregiver-Token": "invite-token",
            "X-Caregiver-Session": "shift-secret",
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["grounding"] == "general_guidance"
    assert payload["sources"] == []
    mock_phrase.assert_not_called()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.mem0.search_memories", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_normal_answer_includes_care_memory_sources(
    mock_phrase, mock_search, _verify, mock_get, client
) -> None:
    mock_get.return_value = _owned_profile()
    mock_search.return_value = [_memory_item("m1", "Takes inhaler at 2pm")]
    mock_phrase.return_value = "The saved facts say the inhaler is at 2pm."
    response = client.post(
        "/profiles/p1/chat",
        json={"question": "When is the inhaler?"},
        headers=_bearer(),
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["grounding"] == "care_memory"
    assert payload["answer"] == "The saved facts say the inhaler is at 2pm."
    assert payload["sources"][0]["excerpt"] == "Takes inhaler at 2pm"
    assert payload["sources"][0]["memory_id"] == "m1"
    assert "saved care facts" in (payload["why"] or "").lower()
    system_prompt = mock_phrase.await_args.kwargs["system_prompt"]
    assert "Never diagnose" in system_prompt
    assert "never invent medication" in system_prompt.lower()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.mem0.search_memories", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_conflicting_memories_are_surfaced(
    mock_phrase, mock_search, _verify, mock_get, client
) -> None:
    mock_get.return_value = _owned_profile()
    mock_search.return_value = [
        _memory_item("m1", "Inhaler at 2pm"),
        _memory_item("m2", "Inhaler at 4pm"),
    ]
    mock_phrase.return_value = "The saved facts list two different inhaler times."
    response = client.post(
        "/profiles/p1/chat",
        json={"question": "When is the inhaler?"},
        headers=_bearer(),
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["grounding"] == "care_memory"
    assert len(payload["sources"]) == 2
    assert "may not agree" in (payload["why"] or "").lower()
    user_prompt = mock_phrase.await_args.kwargs["user_prompt"]
    assert "Inhaler at 2pm" in user_prompt
    assert "Inhaler at 4pm" in user_prompt


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.mem0.search_memories", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_ai_timeout_is_502(mock_phrase, mock_search, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    mock_search.return_value = [_memory_item("m1", "Takes inhaler at 2pm")]
    mock_phrase.side_effect = GroqError("The assistant timed out. Try again.")
    response = client.post(
        "/profiles/p1/chat",
        json={"question": "When is the inhaler?"},
        headers=_bearer(),
    )
    assert response.status_code == 502
    assert "timed out" in response.json()["detail"].lower()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="intruder")
@patch("services.care_memory.mem0.search_memories", new_callable=AsyncMock)
def test_unauthorized_profile_chat_is_403(mock_search, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    response = client.post(
        "/profiles/p1/chat",
        json={"question": "Any allergies?"},
        headers=_bearer(),
    )
    assert response.status_code == 404
    mock_search.assert_not_called()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
def test_chat_rejects_too_long_question(_verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    response = client.post(
        "/profiles/p1/chat",
        json={"question": "x" * 501},
        headers=_bearer(),
    )
    assert response.status_code == 422


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.list_memories_for_profile", new_callable=AsyncMock)
def test_chat_suggestions_require_owner(mock_list, _verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    mock_list.return_value = [{"category": "medication", "text": "Inhaler at 2pm"}]
    response = client.get("/profiles/p1/chat/suggestions", headers=_bearer())
    assert response.status_code == 200
    assert response.json()["suggestions"] == ["What medications are listed?"]


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="intruder")
def test_chat_suggestions_unauthorized_is_403(_verify, mock_get, client) -> None:
    mock_get.return_value = _owned_profile()
    response = client.get("/profiles/p1/chat/suggestions", headers=_bearer())
    assert response.status_code == 404


@patch("routes.caregiver.firebase.validate_caregiver_session", new_callable=AsyncMock)
@patch("services.care_memory.mem0.search_memories", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_caregiver_chat_returns_grounded_answer(
    mock_phrase, mock_search, mock_validate, client
) -> None:
    mock_validate.return_value = {"profile_id": "p1"}
    mock_search.return_value = [_memory_item("m1", "Takes inhaler at 2pm")]
    mock_phrase.return_value = "The saved facts say the inhaler is at 2pm."
    response = client.post(
        "/caregiver/chat",
        json={"question": "When is the inhaler?"},
        headers={
            "X-Caregiver-Token": "invite-token",
            "X-Caregiver-Session": "shift-secret",
        },
    )
    assert response.status_code == 200
    assert response.json()["grounding"] == "care_memory"


def test_phrase_response_maps_timeout() -> None:
    class FakeClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def post(self, *args, **kwargs):
            raise httpx.TimeoutException("timeout")

    with patch("services.groq.httpx.AsyncClient", return_value=FakeClient()):
        with patch("services.groq.settings") as groq_settings:
            groq_settings.groq_api_key = "test-key"
            groq_settings.groq_llm_model = "test-model"
            with pytest.raises(GroqError, match="timed out"):
                asyncio.run(
                    phrase_response(
                        system_prompt="s",
                        user_prompt="u",
                    )
                )

@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.mem0.search_memories", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_food_vs_medication_allergy_no_conflict(
    mock_phrase, mock_search, _verify, mock_get, client
) -> None:
    mock_get.return_value = _owned_profile()
    mock_search.return_value = [
        _memory_item("m1", "Food allergies: Peanuts"),
        _memory_item("m2", "Medication allergies: None"),
    ]
    mock_phrase.return_value = "No medication allergies, but allergic to peanuts."
    response = client.post(
        "/profiles/p1/chat",
        json={"question": "What are the allergies?"},
        headers=_bearer(),
    )
    assert response.status_code == 200
    payload = response.json()
    assert "may not agree" not in (payload["why"] or "").lower()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.mem0.search_memories", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_genuine_same_field_conflict(
    mock_phrase, mock_search, _verify, mock_get, client
) -> None:
    mock_get.return_value = _owned_profile()
    mock_search.return_value = [
        _memory_item("m1", "Food allergies: None"),
        _memory_item("m2", "Food allergies: Peanuts"),
    ]
    mock_phrase.return_value = "There is conflicting info about food allergies."
    response = client.post(
        "/profiles/p1/chat",
        json={"question": "What are the food allergies?"},
        headers=_bearer(),
    )
    assert response.status_code == 200
    payload = response.json()
    assert "may not agree" in (payload["why"] or "").lower()
