from __future__ import annotations

from dataclasses import replace

import pytest

from seminar_day_planner.config import PROJECT_ROOT, Settings


@pytest.fixture
def settings(monkeypatch, tmp_path) -> Settings:
    for name in ("STAFF_PASSWORD", "SESSION_SECRET", "HOST", "PORT", "DATABASE_PATH"):
        monkeypatch.setenv(name, "")
    loaded = Settings.from_environment(tmp_path)
    return replace(loaded, migrations_root=PROJECT_ROOT / "sql" / "migrations")


def test_blank_settings_fall_back_to_defaults(settings) -> None:
    assert settings.staff_password == "seminar-day"
    assert (settings.host, settings.port) == ("127.0.0.1", 8080)
    settings.validate_for_startup()


def test_network_mode_refuses_published_passwords_and_secrets(settings) -> None:
    network = replace(settings, host="0.0.0.0")
    with pytest.raises(ValueError, match="STAFF_PASSWORD"):
        network.validate_for_startup()
    network = replace(network, staff_password="private")
    for secret in ("local-demo-secret-change-me", "change-this-before-lan-use"):
        with pytest.raises(ValueError, match="SESSION_SECRET"):
            replace(network, session_secret=secret).validate_for_startup()
    replace(network, session_secret="a long private value").validate_for_startup()


def test_demo_never_uses_real_storage(settings) -> None:
    demo = settings.for_demo()
    assert demo.database_path != settings.database_path
    assert demo.export_root != settings.export_root


def test_example_file_secret_is_refused_on_a_network() -> None:
    from seminar_day_planner.config import PUBLIC_SECRETS

    lines = (PROJECT_ROOT / ".env.example").read_text(encoding="utf-8").splitlines()
    secret = next(line.split("=", 1)[1] for line in lines if line.startswith("SESSION_SECRET="))
    assert secret in PUBLIC_SECRETS
