"""Phase 5 handover: structured sections, fallback, no invented events."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from services.care_memory import (
    EMPTY_HANDOVER_SUMMARY,
    build_handover_payload,
    classify_handover_sections,
)
from services.groq import GroqError


def _fact(
    text: str,
    *,
    category: str = "note",
    memory_id: str = "m1",
    important: bool = False,
    created_at: str | None = None,
    source: str | None = "Parent",
) -> dict:
    return {
        "memory_id": memory_id,
        "text": text,
        "category": category,
        "source": source,
        "verified_by": "Sam",
        "important": important,
        "created_at": created_at,
        "updated_at": created_at,
    }


def test_standing_medication_is_watch_out_not_completed() -> None:
    sections = classify_handover_sections(
        [_fact("Inhaler at 2pm", category="medication", memory_id="med")]
    )
    assert sections["completed"] == []
    assert len(sections["watch_outs"]) == 1
    assert sections["watch_outs"][0]["text"] == "Inhaler at 2pm"
    assert sections["watch_outs"][0]["priority"] == "normal"
    assert sections["watch_outs"][0]["confidence"] == "from_care_memory"


def test_allergy_is_urgent_watch_out() -> None:
    sections = classify_handover_sections(
        [_fact("Severe peanut allergy", category="note", memory_id="a1", important=True)]
    )
    assert sections["watch_outs"][0]["priority"] == "urgent"
    assert "peanut" in sections["watch_outs"][0]["excerpt"]


def test_appointment_and_question_and_pending_and_completed() -> None:
    sections = classify_handover_sections(
        [
            _fact("Therapy Thursday 10am", category="appointment", memory_id="u1"),
            _fact("Ask the parent about snack preferences?", category="note", memory_id="q1"),
            _fact("Follow up on the school form", category="note", memory_id="p1"),
            _fact("Completed: packed spare clothes", category="note", memory_id="c1"),
        ]
    )
    assert [row["memory_id"] for row in sections["upcoming"]] == ["u1"]
    assert [row["memory_id"] for row in sections["questions"]] == ["q1"]
    assert [row["memory_id"] for row in sections["pending"]] == ["p1"]
    assert [row["memory_id"] for row in sections["completed"]] == ["c1"]


def test_what_changed_uses_previous_handover_time_only() -> None:
    older = _fact("Nap after lunch", category="routine", memory_id="old", created_at="2026-09-01T10:00:00+00:00")
    newer = _fact("New rash on left arm", category="symptom", memory_id="new", created_at="2026-09-06T12:00:00+00:00")
    payload = build_handover_payload(
        [older, newer],
        previous_generated_at="2026-09-05T00:00:00+00:00",
        generated_at="2026-09-06T13:00:00+00:00",
    )
    assert [row["memory_id"] for row in payload["what_changed"]] == ["new"]
    assert payload["has_facts"] is True
    first = build_handover_payload([older, newer], previous_generated_at=None)
    assert first["what_changed"] == []


def test_empty_profile_does_not_invent_sections() -> None:
    payload = build_handover_payload([])
    assert payload["summary"] == EMPTY_HANDOVER_SUMMARY
    assert payload["has_facts"] is False
    assert payload["watch_outs"] == []
    assert payload["pending"] == []
    assert payload["completed"] == []
    assert "invent" not in payload["summary"].lower()


def test_deterministic_summary_does_not_claim_dose_was_given() -> None:
    payload = build_handover_payload(
        [_fact("Inhaler at 2pm", category="medication")],
        summary=None,
    )
    assert "does not record whether a medication was given" in payload["summary"].lower()
    assert "administered" not in payload["summary"].lower()


def _bearer() -> dict[str, str]:
    return {"Authorization": "Bearer id-token"}


def _owned_profile() -> dict:
    return {"profile_id": "p1", "name": "Alex", "admin_uid": "user-1"}


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.firebase.get_handover_cache", new_callable=AsyncMock)
@patch("services.care_memory.firebase.set_handover_cache", new_callable=AsyncMock)
@patch("services.care_memory.list_memories_for_profile", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_admin_handover_keeps_summary_and_adds_sections(
    mock_phrase, mock_list, mock_set, mock_get_cache, _verify, mock_get, client
) -> None:
    mock_get.return_value = _owned_profile()
    mock_get_cache.return_value = (None, -1, 1, None)
    mock_list.return_value = [_fact("Inhaler at 2pm", category="medication")]
    mock_phrase.return_value = "Keep the inhaler schedule from the care profile."
    response = client.get("/profiles/p1/handover", headers=_bearer())
    assert response.status_code == 200
    payload = response.json()
    assert payload["summary"] == "Keep the inhaler schedule from the care profile."
    assert payload["has_facts"] is True
    assert payload["fallback"] is False
    assert payload["watch_outs"][0]["text"] == "Inhaler at 2pm"
    assert payload["completed"] == []
    mock_set.assert_called_once()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.firebase.get_handover_cache", new_callable=AsyncMock)
@patch("services.care_memory.firebase.set_handover_cache", new_callable=AsyncMock)
@patch("services.care_memory.list_memories_for_profile", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_groq_failure_returns_structured_fallback_not_502(
    mock_phrase, mock_list, mock_set, mock_get_cache, _verify, mock_get, client
) -> None:
    mock_get.return_value = _owned_profile()
    mock_get_cache.return_value = (None, -1, 1, None)
    mock_list.return_value = [_fact("Inhaler at 2pm", category="medication")]
    mock_phrase.side_effect = GroqError("The assistant timed out. Try again.")
    response = client.get("/profiles/p1/handover", headers=_bearer())
    assert response.status_code == 200
    payload = response.json()
    assert payload["fallback"] is True
    assert payload["watch_outs"][0]["text"] == "Inhaler at 2pm"
    assert "inhaler" in payload["summary"].lower()
    assert "does not record whether a medication was given" in payload["summary"].lower()


@patch("deps.profile_auth.firebase.get_profile", new_callable=AsyncMock)
@patch("deps.profile_auth.firebase.verify_id_token", return_value="user-1")
@patch("services.care_memory.firebase.get_handover_cache", new_callable=AsyncMock)
@patch("services.care_memory.list_memories_for_profile", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_cached_handover_skips_generation_until_refresh(
    mock_phrase, mock_list, mock_get_cache, _verify, mock_get, client
) -> None:
    mock_get.return_value = _owned_profile()
    cached = build_handover_payload(
        [_fact("Inhaler at 2pm", category="medication")],
        generated_at="2026-09-06T10:00:00+00:00",
        from_cache=False,
    )
    mock_get_cache.return_value = (cached, 3, 3, "2026-09-06T10:00:00+00:00")
    response = client.get("/profiles/p1/handover", headers=_bearer())
    assert response.status_code == 200
    assert response.json()["from_cache"] is True
    mock_list.assert_not_called()
    mock_phrase.assert_not_called()

    mock_list.return_value = [_fact("Inhaler at 2pm", category="medication")]
    mock_phrase.return_value = "Refreshed briefing."
    with patch("services.care_memory.firebase.set_handover_cache", new_callable=AsyncMock):
        refreshed = client.get("/profiles/p1/handover?refresh=true", headers=_bearer())
    assert refreshed.status_code == 200
    assert refreshed.json()["from_cache"] is False
    mock_phrase.assert_called_once()


@patch("routes.caregiver.firebase.validate_caregiver_session", new_callable=AsyncMock)
@patch("services.care_memory.firebase.get_handover_cache", new_callable=AsyncMock)
@patch("services.care_memory.firebase.set_handover_cache", new_callable=AsyncMock)
@patch("services.care_memory.list_memories_for_profile", new_callable=AsyncMock)
@patch("services.care_memory.groq.phrase_response", new_callable=AsyncMock)
def test_caregiver_handover_is_structured(
    mock_phrase, mock_list, _set, mock_get_cache, mock_validate, client
) -> None:
    mock_validate.return_value = {"profile_id": "p1"}
    mock_get_cache.return_value = (None, -1, 1, None)
    mock_list.return_value = [_fact("Therapy Thursday", category="appointment")]
    mock_phrase.return_value = "Therapy is listed as an upcoming appointment."
    response = client.get(
        "/caregiver/handover",
        headers={
            "X-Caregiver-Token": "invite-token",
            "X-Caregiver-Session": "session-secret",
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["upcoming"][0]["text"] == "Therapy Thursday"
    assert payload["summary"]
