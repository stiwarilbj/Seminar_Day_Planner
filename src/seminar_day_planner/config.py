from __future__ import annotations

import os
from dataclasses import dataclass, replace
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PASSWORD = "seminar-day"
DEFAULT_SECRET = "local-demo-secret-change-me"
# Values that ship with the project. Anyone can read them, so they are refused on a network.
PUBLIC_SECRETS = {DEFAULT_SECRET, "change-this-before-lan-use"}
LOCAL_HOSTS = {"127.0.0.1", "localhost"}


def _env(name: str, default: str = "") -> str:
    """Read a setting, treating a blank value the same as a missing one."""
    return os.getenv(name, "").strip() or default


@dataclass(frozen=True, slots=True)
class Settings:
    project_root: Path
    database_path: Path
    runtime_root: Path
    export_root: Path
    migrations_root: Path
    staff_password: str
    session_secret: str
    host: str
    port: int
    allowed_email_domain: str | None
    school_name: str
    event_name: str
    responses_close: str | None
    demo: bool = False

    @classmethod
    def from_environment(cls, project_root: Path = PROJECT_ROOT) -> Settings:
        load_dotenv(project_root / ".env")
        configured_database = Path(_env("DATABASE_PATH", "runtime/database/seminar_day.db"))
        if not configured_database.is_absolute():
            configured_database = project_root / configured_database
        port = _env("PORT", "8080")
        if not port.isdigit():
            raise ValueError(f"PORT in .env must be a number, not '{port}'.")
        runtime_root = project_root / "runtime"
        return cls(
            project_root=project_root,
            database_path=configured_database,
            runtime_root=runtime_root,
            export_root=runtime_root / "exports",
            migrations_root=project_root / "sql" / "migrations",
            staff_password=_env("STAFF_PASSWORD", DEFAULT_PASSWORD),
            session_secret=_env("SESSION_SECRET", DEFAULT_SECRET),
            host=_env("HOST", "127.0.0.1"),
            port=int(port),
            allowed_email_domain=_env("ALLOWED_EMAIL_DOMAIN").lower().lstrip("@") or None,
            school_name=_env("SCHOOL_NAME", "Dover-Sherborn High School"),
            event_name=_env("EVENT_NAME", "Seminar Day"),
            responses_close=_env("RESPONSES_CLOSE") or None,
        )

    def for_demo(self) -> Settings:
        """Point at throwaway demo storage so a demo can never touch real data."""
        return replace(
            self,
            demo=True,
            database_path=self.runtime_root / "database" / "demo.db",
            export_root=self.runtime_root / "exports" / "demo",
            allowed_email_domain=None,
        )

    def prepare_runtime_directories(self) -> None:
        for directory in (
            self.database_path.parent,
            self.export_root,
        ):
            directory.mkdir(parents=True, exist_ok=True)

    def validate_for_startup(self) -> None:
        if not self.migrations_root.is_dir():
            raise ValueError(
                f"Missing {self.migrations_root}. Install from the project folder with: "
                "python -m pip install -e ."
            )
        if self.host not in LOCAL_HOSTS:
            if self.staff_password == DEFAULT_PASSWORD:
                raise ValueError("Change STAFF_PASSWORD in .env before sharing on a network.")
            if self.session_secret in PUBLIC_SECRETS:
                raise ValueError("Change SESSION_SECRET in .env before sharing on a network.")
