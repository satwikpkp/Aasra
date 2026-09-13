from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from services.emergency_card import is_valid_phone

MemoryCategory = Literal[
    "medication",
    "routine",
    "preference",
    "symptom",
    "appointment",
    "contact",
    "note",
]


class CreateProfileRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class ProfileResponse(BaseModel):
    profile_id: str
    name: str


class RememberTextRequest(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    category: MemoryCategory = "note"
    source: str | None = Field(default=None, max_length=120)
    verified_by: str | None = Field(default=None, max_length=120)
    important: bool = False


class RememberResponse(BaseModel):
    ok: bool = True
    message: str = "Saved to care memory."
    replayed: bool = False


class MemoryItem(BaseModel):
    memory_id: str
    text: str
    category: MemoryCategory
    source: str | None = None
    verified_by: str | None = None
    important: bool = False
    kind: Literal["saved_fact"] = "saved_fact"
    created_at: str | None = None
    updated_at: str | None = None


class MemoryListResponse(BaseModel):
    items: list[MemoryItem]


class UpdateMemoryRequest(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    category: MemoryCategory = "note"
    source: str | None = Field(default=None, max_length=120)
    verified_by: str | None = Field(default=None, max_length=120)
    important: bool = False


class UpdateProfileRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class WorkspaceResponse(BaseModel):
    profile_id: str
    name: str
    care_status: Literal["empty", "active"]
    care_status_label: str
    key_needs: list[str]
    last_updated_at: str | None = None
    memory_count: int = 0


class TranscribeResponse(BaseModel):
    text: str


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=500)

    @field_validator("question")
    @classmethod
    def strip_question(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Question cannot be empty.")
        return stripped


ChatGrounding = Literal["care_memory", "general_guidance", "no_match"]


class ChatSource(BaseModel):
    memory_id: str | None = None
    category: MemoryCategory | None = None
    excerpt: str
    source: str | None = None
    verified_by: str | None = None


class ChatResponse(BaseModel):
    answer: str
    grounding: ChatGrounding = "no_match"
    sources: list[ChatSource] = Field(default_factory=list)
    why: str | None = None


class ChatSuggestionsResponse(BaseModel):
    suggestions: list[str]


HandoverConfidence = Literal["from_care_memory", "uncertain"]
HandoverPriority = Literal["urgent", "normal"]


class HandoverItem(BaseModel):
    text: str
    category: MemoryCategory | None = None
    memory_id: str | None = None
    source: str | None = None
    verified_by: str | None = None
    confidence: HandoverConfidence = "from_care_memory"
    priority: HandoverPriority = "normal"
    excerpt: str | None = None


class HandoverResponse(BaseModel):
    summary: str
    current_status: str = ""
    what_changed: list[HandoverItem] = Field(default_factory=list)
    completed: list[HandoverItem] = Field(default_factory=list)
    pending: list[HandoverItem] = Field(default_factory=list)
    upcoming: list[HandoverItem] = Field(default_factory=list)
    watch_outs: list[HandoverItem] = Field(default_factory=list)
    questions: list[HandoverItem] = Field(default_factory=list)
    generated_at: str | None = None
    from_cache: bool = False
    fallback: bool = False
    fallback_reason: str | None = None
    has_facts: bool = False


class EmergencyLine(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    detail: str = Field(default="", max_length=240)

    @field_validator("name", "detail")
    @classmethod
    def strip_line(cls, value: str) -> str:
        return value.strip()

    @field_validator("name")
    @classmethod
    def require_name(cls, value: str) -> str:
        if not value:
            raise ValueError("Name cannot be empty.")
        return value


class EmergencyContact(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    phone: str = Field(min_length=7, max_length=32)
    relationship: str = Field(default="", max_length=80)

    @field_validator("name", "phone", "relationship")
    @classmethod
    def strip_contact(cls, value: str) -> str:
        return value.strip()

    @field_validator("phone")
    @classmethod
    def require_phone(cls, value: str) -> str:
        if not is_valid_phone(value):
            raise ValueError("Enter a phone number with at least 7 digits.")
        return value


EmergencyVerificationStatus = Literal[
    "empty",
    "incomplete",
    "not_verified",
    "stale",
    "verified",
]


class EmergencyCardResponse(BaseModel):
    content: str
    profile_name: str = ""
    display_name: str = ""
    conditions: list[EmergencyLine] = Field(default_factory=list)
    allergies: list[EmergencyLine] = Field(default_factory=list)
    medications: list[EmergencyLine] = Field(default_factory=list)
    contacts: list[EmergencyContact] = Field(default_factory=list)
    notes: str = ""
    verified_at: str | None = None
    verification_status: EmergencyVerificationStatus = "empty"
    missing_fields: list[str] = Field(default_factory=list)
    structured: bool = False


class CaregiverLinkResponse(BaseModel):
    link_id: str
    status: str
    token_preview: str = "••••"
    token: str | None = None
    url: str | None = None
    caregiver_name: str | None = None
    locked_ip: str | None = None
    created_at: str | None = None
    expires_at: str | None = None
    last_used_at: str | None = None


class CaregiverSessionRequest(BaseModel):
    caregiver_name: str = Field(min_length=1, max_length=80)


class CaregiverSessionResponse(BaseModel):
    ok: str
    caregiver_name: str
    session_token: str


class SetEmergencyCardRequest(BaseModel):
    content: str | None = Field(default=None, max_length=4000)
    display_name: str | None = Field(default=None, max_length=120)
    conditions: list[EmergencyLine] | None = None
    allergies: list[EmergencyLine] | None = None
    medications: list[EmergencyLine] | None = None
    contacts: list[EmergencyContact] | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_card_payload(self) -> "SetEmergencyCardRequest":
        if self.has_structured_fields:
            name = (self.display_name or "").strip()
            if not name:
                raise ValueError("Name is required.")
            if not self.allergies:
                raise ValueError("Add at least one allergy entry, or write None known.")
            if not self.medications:
                raise ValueError("Add at least one medication entry, or write None known.")
            if not self.contacts:
                raise ValueError("Add at least one emergency contact with a phone number.")
            return self
        if self.content and self.content.strip():
            return self
        raise ValueError("Emergency card cannot be empty.")

    @property
    def has_structured_fields(self) -> bool:
        return any(
            value is not None
            for value in (
                self.display_name,
                self.conditions,
                self.allergies,
                self.medications,
                self.contacts,
                self.notes,
            )
        )


class ErrorResponse(BaseModel):
    detail: str
