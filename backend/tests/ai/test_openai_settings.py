"""Check backend configuration without loading local credentials or calling AI."""

import os

from app.core.config import Settings


def test_openai_key_is_optional(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    assert Settings(_env_file=None).OPENAI_API_KEY.get_secret_value() == ""

    monkeypatch.setenv("OPENAI_API_KEY", "")
    assert Settings(_env_file=None).OPENAI_API_KEY.get_secret_value() == ""


def test_openai_key_precedence_masking_and_gemini_isolation(tmp_path, monkeypatch):
    for name in os.environ.copy():
        if name.upper().startswith(("OPENAI_API_KEY", "GEMINI_API_KEY")):
            monkeypatch.delenv(name)
    env_file = tmp_path / ".env"
    env_file.write_text("OPENAI_API_KEY=file-fixture\nGEMINI_API_KEY=gemini-fixture\n")

    config = Settings(_env_file=env_file)
    assert config.OPENAI_API_KEY.get_secret_value() == "file-fixture"
    assert "file-fixture" not in repr(config)
    assert config.get_gemini_api_keys() == ["gemini-fixture"]

    monkeypatch.setenv("OPENAI_API_KEY", "process-fixture")
    override = Settings(_env_file=env_file)
    assert override.OPENAI_API_KEY.get_secret_value() == "process-fixture"
    assert "process-fixture" not in repr(override)
