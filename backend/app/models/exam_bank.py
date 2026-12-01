"""Bank requests and Finalize responses for the EXT-04 integration."""

from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.exam_metadata import ExamMetadata
from app.models.schemas import AnswersMatrixResponse, PreviewSnapshotResponse, SessionDetailResponse


def _label(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Name must not be blank")
    return value


class BankItemPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, max_length=255)
    tags: list[str] | None = None

    @model_validator(mode="after")
    def validate_patch(self) -> "BankItemPatch":
        if not self.model_fields_set or any(
            getattr(self, key) is None for key in self.model_fields_set
        ):
            raise ValueError("Supply a name or a list of tags")
        return self

    @field_validator("display_name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        return _label(value) if value is not None else None


class DraftMetadataPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, max_length=255)
    metadata: ExamMetadata | None = None
    save_action: Literal["append_existing", "create_new"] | None = None
    new_display_name: str | None = Field(default=None, max_length=255)
    new_tags: list[str] | None = None

    @field_validator("title", "new_display_name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        return _label(value) if value is not None else None

    @model_validator(mode="after")
    def validate_patch(self) -> "DraftMetadataPatch":
        if not self.model_fields_set or any(
            key in self.model_fields_set and getattr(self, key) is None
            for key in ("title", "metadata")
        ):
            raise ValueError("Supply draft changes with a non-null title and metadata object")
        return self


class BankFilters(BaseModel):
    school: str | None = None
    subject: str | None = None
    exam_type: str | None = None
    grade: int | None = Field(default=None, ge=1, le=12)
    semester: int | None = Field(default=None, ge=1, le=2)
    academic_year: str | None = Field(default=None, pattern=r"^[0-9]{4}-[0-9]{4}$")
    exam_date: date | None = None
    duration_minutes: int | None = Field(default=None, gt=0)
    q: str | None = Field(default=None, max_length=255)
    exam_date_from: date | None = None
    exam_date_to: date | None = None
    created_from: date | None = None
    created_to: date | None = None
    generation_mode: Literal["ai_generation", "shuffle_only"] | None = None
    tags: list[str] = Field(default_factory=list)
    page: int = Field(default=1, ge=1, le=1_000_000)
    page_size: int = Field(default=20, ge=1, le=100)

    @model_validator(mode="after")
    def validate_filters(self) -> "BankFilters":
        ExamMetadata.model_validate(
            {name: getattr(self, name) for name in ExamMetadata.model_fields}
        )
        if (
            self.exam_date_from
            and self.exam_date_to
            and self.exam_date_from > self.exam_date_to
            or self.created_from
            and self.created_to
            and self.created_from > self.created_to
        ):
            raise ValueError("Date range starts after it ends")
        return self

    def database_filters(self) -> dict[str, object]:
        raw = self.model_dump(mode="json", exclude_none=True)
        meta = ExamMetadata.model_validate(
            {name: raw.pop(name) for name in ExamMetadata.model_fields if name in raw}
        )
        return raw | meta.model_dump(mode="json", exclude_none=True)


class BankVersionCode(BaseModel):
    version_id: UUID
    public_version_code: str


class DraftMetadataState(BaseModel):
    title: str
    metadata: ExamMetadata
    save_action: Literal["append_existing", "create_new"] | None
    new_display_name: str | None
    new_tags: list[str]
    source_bank_item_id: UUID | None
    append_available: bool


class BankSessionDetailResponse(SessionDetailResponse):
    bank_draft: DraftMetadataState


class BankPreviewContext(BaseModel):
    title: str
    metadata: ExamMetadata
    bank_item_id: UUID | None
    bank_display_name: str
    save_action: Literal["append_existing", "create_new"]
    version_mapping: list[BankVersionCode]
    preview_revision: str | None


class BankPreviewResponse(PreviewSnapshotResponse, BankPreviewContext):
    pass


class BankMatrixResponse(AnswersMatrixResponse):
    version_mapping: list[BankVersionCode]


class BankApproveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    preview_revision: str = Field(min_length=1, max_length=128, pattern=r"^\S+$")


class FinalizeReceipt(BaseModel):
    session_id: UUID
    status: Literal["approved"]
    approved_at: str
    message: str
    bank_item_id: UUID
    save_action: Literal["append_existing", "create_new"]
    preview_revision: str | None
    versions: list[BankVersionCode]
