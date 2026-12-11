"""Backend validation and backward-compatibility tests for UI-08 (100-char exam title limit)."""

from unittest.mock import MagicMock, patch

import pytest
from pydantic import ValidationError

from app.models.exam_bank import BankItemPatch, DraftMetadataPatch
from app.models.exam_title import (
    EXAM_TITLE_ERROR,
    MAX_EXAM_TITLE_LENGTH,
    default_clone_title,
    validate_exam_title,
)
from app.models.schemas import SessionCloneRequest, SessionCreate, SessionUpdate


@pytest.mark.parametrize("bad", ["", "   ", "\t\n", "a" * 101, "📚" * 101])
def test_ui08_rejects_empty_and_over_limit_titles(bad):
    with pytest.raises(ValueError, match=EXAM_TITLE_ERROR):
        validate_exam_title(bad)

    with pytest.raises(ValidationError):
        SessionCreate(title=bad)
    with pytest.raises(ValidationError):
        SessionUpdate(title=bad)
    with pytest.raises(ValidationError):
        SessionCloneRequest(new_title=bad)
    with pytest.raises(ValidationError):
        BankItemPatch(display_name=bad)
    with pytest.raises(ValidationError):
        DraftMetadataPatch(title=bad)
    with pytest.raises(ValidationError):
        DraftMetadataPatch(new_display_name=bad)


@pytest.mark.parametrize("good", ["A", "a" * 99, "a" * 100, "📚" * 100, f"  {'a' * 100}  "])
def test_ui08_accepts_1_to_100_code_points_after_trim(good):
    expected = good.strip()
    assert SessionCreate(title=good).title == expected
    assert SessionUpdate(title=good).title == expected
    assert SessionCloneRequest(new_title=good).new_title == expected
    assert BankItemPatch(display_name=good).display_name == expected
    assert DraftMetadataPatch(title=good).title == expected
    assert DraftMetadataPatch(new_display_name=good).new_display_name == expected


def test_ui08_nfc_and_nfd_equivalence():
    nfd = "e\u0301" * MAX_EXAM_TITLE_LENGTH
    nfc = "é" * MAX_EXAM_TITLE_LENGTH
    assert len(nfd) == 200
    assert len(nfc) == 100
    assert SessionCreate(title=nfd).title == nfc
    with pytest.raises(ValidationError):
        SessionCreate(title=nfd + "a")


def test_ui08_optional_fields_and_legacy_metadata_edit_remain_accepted():
    assert SessionUpdate().title is None
    assert SessionCloneRequest().new_title is None
    # Editing metadata only on a legacy session (>100-char title) must succeed without sending title.
    patch = DraftMetadataPatch(metadata={"school": "THPT Chu Văn An"})
    assert patch.title is None
    assert patch.metadata is not None


def test_ui08_default_clone_title_caps_at_100_chars():
    long_title = "Á" * 150
    cloned = default_clone_title(long_title)
    assert len(cloned) <= MAX_EXAM_TITLE_LENGTH
    assert cloned.endswith(" (Bản sao)")


def test_ui08_clone_endpoint_caps_default_title_when_rpc_enabled(
    client, mock_supabase_user, test_user_id
):
    auth_headers = {"Authorization": "Bearer mock-valid-jwt-token"}
    mock_supabase_user.auth.get_user.return_value.user.id = test_user_id
    mock_supabase_user.auth.get_user.return_value.user.user_metadata = {"name": "Test User"}
    source = "716f3999-da78-46f5-88a3-3d11b9534374"
    copy = "8bcaf48e-f100-4fb5-a10e-c6e2179fde96"
    long_title = "Đ" * 120
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = [
        {"user_id": test_user_id, "title": long_title}
    ]
    expected_title = default_clone_title(long_title)
    db.rpc.return_value.execute.return_value.data = {
        "id": copy,
        "user_id": test_user_id,
        "title": expected_title,
        "subject": "Toán",
        "grade": 12,
        "status": "draft",
        "created_at": "2026-10-18T12:00:00Z",
        "updated_at": "2026-10-18T12:00:00Z",
    }
    with (
        patch("app.api.dependencies.get_supabase_client", return_value=mock_supabase_user),
        patch("app.api.dependencies.get_authenticated_client", return_value=db),
    ):
        response = client.post(f"/api/sessions/{source}/clone", headers=auth_headers)

    assert response.status_code == 201, response.text
    assert len(expected_title) <= MAX_EXAM_TITLE_LENGTH
    db.rpc.assert_called_once_with(
        "ext04_create_draft",
        {
            "p_title": expected_title,
            "p_subject": None,
            "p_grade": None,
            "p_source_id": source,
        },
    )


def test_ui08_read_legacy_session_with_over_100_char_title_accepted(test_user_id):
    from app.models.schemas import SessionDetailResponse, SessionItem

    session_id = "716f3999-da78-46f5-88a3-3d11b9534374"
    legacy_title = "Đề thi cũ " + ("X" * 180)
    session_row = {
        "id": session_id,
        "user_id": test_user_id,
        "title": legacy_title,
        "subject": "Toán",
        "grade": 12,
        "status": "draft",
        "created_at": "2026-10-18T12:00:00Z",
        "updated_at": "2026-10-18T12:00:00Z",
    }
    item = SessionItem.model_validate(session_row)
    detail = SessionDetailResponse(
        **session_row,
        source_revision="rev-1",
        source_questions=[],
        exam_versions=[],
        generation_config={},
        blueprint_summary={
            "is_ready": False,
            "total_questions": 0,
            "questions_with_blueprint": 0,
            "confirmed_blueprints": 0,
            "supported_modes": [],
        },
    )
    assert item.title == legacy_title
    assert detail.title == legacy_title
