from __future__ import annotations

from pathlib import Path

from sqlalchemy.orm import Session

from seminar_day_planner.config import PROJECT_ROOT
from seminar_day_planner.database.repository import (
    ensure_default_event,
    event_counts,
    list_seminars,
)
from seminar_day_planner.ingestion.parsers import parse_upload
from seminar_day_planner.ingestion.service import confirm_import_batch, stage_import_batch

DEMO_ROOT = PROJECT_ROOT / "demo"
SEMINARS_FILE = "seminars.csv"
RESPONSES_FILE = "form_responses.csv"


def clear_demo_database(database_path: Path) -> None:
    """Remove the previous demo so every demo starts from the same place."""
    for suffix in ("", "-wal", "-shm"):
        database_path.with_name(database_path.name + suffix).unlink(missing_ok=True)


def seed_demo_data(session: Session, demo_root: Path = DEMO_ROOT) -> int:
    """Load the files in demo/ through the same import path staff use."""
    event_id = ensure_default_event(session).id
    counts = event_counts(session, event_id)
    if counts["students"] and counts["seminars"]:
        return event_id

    for filename, target in ((SEMINARS_FILE, "seminar"), (RESPONSES_FILE, "student")):
        known = [row["title"] for row in list_seminars(session, event_id)]
        content = (demo_root / filename).read_bytes()
        preview = parse_upload(filename, content, target, known)
        batch = stage_import_batch(session, event_id, preview, filename)
        confirm_import_batch(session, batch.id)
    return event_id
