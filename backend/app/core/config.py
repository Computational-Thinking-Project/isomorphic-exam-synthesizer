from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "INFO"

    # AI Service
    OPENAI_API_KEY: SecretStr = SecretStr("")
    AI_PRIMARY_PROVIDER: Literal["gemini", "openai"] = "gemini"
    AI_FALLBACK_PROVIDER: Literal["", "gemini", "openai"] = ""
    OPENAI_MODEL: str = Field(default="gpt-6-luna", pattern=r"^[a-zA-Z0-9._-]{1,100}$")
    OPENAI_MAX_CONCURRENCY: int = Field(default=2, ge=1, le=8)
    OPENAI_REQUEST_TIMEOUT_SECONDS: float = Field(default=25, gt=0, allow_inf_nan=False)
    AI_REVIEW_INTERVAL_WARNINGS: bool = False

    @model_validator(mode="after")
    def distinct_providers(self) -> "Settings":
        if self.AI_PRIMARY_PROVIDER == self.AI_FALLBACK_PROVIDER:
            raise ValueError("Primary and fallback providers must differ")
        return self

    def ai_providers(self) -> tuple[str, ...]:
        available = {"gemini": bool(self.get_gemini_api_keys()),
                     "openai": bool(self.OPENAI_API_KEY.get_secret_value().strip())}
        names = (self.AI_PRIMARY_PROVIDER, self.AI_FALLBACK_PROVIDER)
        if names[0] == "openai" and not available["openai"]:
            return ("gemini",) if available["gemini"] else ()
        return tuple(name for name in names if name and available[name])
    GEMINI_API_KEY: SecretStr = SecretStr("")
    GEMINI_API_KEY_1: SecretStr = SecretStr("")
    GEMINI_API_KEY_2: SecretStr = SecretStr("")
    GEMINI_API_KEY_3: SecretStr = SecretStr("")
    GEMINI_API_KEY_4: SecretStr = SecretStr("")
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_THINKING_BUDGET: int | None = Field(default=None, ge=0, le=24576)
    GEMINI_MAX_CONCURRENCY: int = Field(default=3, ge=1, le=3)
    GEMINI_REQUEST_TIMEOUT_SECONDS: float = Field(default=120, gt=0, allow_inf_nan=False)
    GEMINI_KEY_COOLDOWN_SECONDS: float = Field(default=5, gt=0, allow_inf_nan=False)
    # Per-key quota. Gemini counts quota per Google Cloud project, so these hold
    # only when each key belongs to its own project. Defaults match the free tier
    # of Gemini 3.5 Flash Lite (AI Studio, 12/2026).
    GEMINI_KEY_RPM: int = Field(default=15, ge=1)
    GEMINI_KEY_RPD: int = Field(default=500, ge=1)
    LAZY_GENERATION_ENABLED: bool = True

    def get_gemini_api_keys(self) -> list[str]:
        """Return distinct configured keys without exposing them in settings repr."""
        secrets = (
            self.GEMINI_API_KEY,
            self.GEMINI_API_KEY_1,
            self.GEMINI_API_KEY_2,
            self.GEMINI_API_KEY_3,
            self.GEMINI_API_KEY_4,
        )
        return list(
            dict.fromkeys(
                value for secret in secrets if (value := secret.get_secret_value().strip())
            )
        )

    # Supabase Credentials
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: SecretStr = SecretStr("")

    # Security & Limits
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"
    MAX_UPLOAD_SIZE_MB: int = 10
    ADMIN_EMAILS: str = ""  # Comma-separated list of admin emails (SEC-08 / TASK-207c)

    # Integrated EXT features default to True for the Exam Mirror architecture.
    # Requires applied DB migrations (030-036) and private Storage bucket in live environments.
    PRIVATE_EXPORT_ENABLED: bool = True
    PRIVATE_EXPORT_BUCKET: str = "exam-export-bundles"
    PRIVATE_EXPORT_RPC_TIMEOUT_SECONDS: int | None = Field(default=None, ge=1, le=120)
    PRIVATE_EXPORT_STORAGE_TIMEOUT_SECONDS: int | None = Field(default=None, ge=1, le=300)
    # EXT-03 G5 (I-EXT-05): config body, packaging_key and EXT rounds. Needs migration 035.
    EXT03_CONFIGURED_EXPORT_ENABLED: bool = True
    # EXT-03 I-EXT-04: OMR bubble sheet export gate.
    EXT03_OMR_EXPORT_ENABLED: bool = True

    # EXT-04 Bank, Finalize, and workspace read models. Needs migrations 030-036.
    EXT04_REHEARSAL_ENABLED: bool = True

    # True/false groups and short answers. Needs migrations 043-044. While off, ingestion
    # accepts single-choice exams only, so no other stage can receive the new types.
    QUESTION_TYPES_ENABLED: bool = True

    # Ports
    BACKEND_PORT: int = 8000
    FRONTEND_PORT: int = 3000

    model_config = SettingsConfigDict(
        env_file=(".env", "backend/.env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
