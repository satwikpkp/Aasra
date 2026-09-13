"""Shared fixtures for Phase 0 baseline tests. No live Firebase / Mem0 / Groq."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from main import app
from services.idempotency import reset_idempotency_store


@pytest.fixture(autouse=True)
def _reset_idempotency() -> None:
    reset_idempotency_store()


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)
