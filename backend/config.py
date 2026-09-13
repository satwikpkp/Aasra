from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    mem0_api_key: str = ""

    groq_api_key: str = ""
    groq_llm_model: str = "openai/gpt-oss-20b"
    groq_whisper_model: str = "whisper-large-v3-turbo"

    firebase_service_account_path: str = "firebase-service-account.json"
    caregiver_link_base_url: str = "careloop://c"
    caregiver_link_ttl_hours: int = 168
    caregiver_session_ttl_hours: int = 12

    # Comma-separated browser origins. Native Expo Go does not use CORS.
    cors_origins: str = (
        "http://localhost:8081,http://127.0.0.1:8081,"
        "http://localhost:8082,http://127.0.0.1:8082,"
        "http://localhost:8083,http://127.0.0.1:8083,"
        "http://localhost:19006,http://127.0.0.1:19006"
    )


settings = Settings()


def cors_origin_list(raw: str | None = None) -> list[str]:
    source = settings.cors_origins if raw is None else raw
    return [part.strip() for part in source.split(",") if part.strip()]


def mem0_user_id(profile_id: str) -> str:
    """Returns the Mem0 user_id to scope memories to a care profile."""
    return f"profile_{profile_id}"
