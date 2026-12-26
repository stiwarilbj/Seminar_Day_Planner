from __future__ import annotations

import zipfile

import pytest
from sqlalchemy import select

from seminar_day_planner.database.engine import session_scope
from seminar_day_planner.database.models import Assignment, SeminarSession
from seminar_day_planner.exports import export_schedule_bundle
from seminar_day_planner.exports.bundle import pdf_text
from seminar_day_planner.scheduling.solver import generate_and_persist_schedule
from seminar_day_planner.types import SchedulingConfiguration
from tests.test_solver import seed_small_problem


def test_export_bundle_contains_all_output_types(engine, tmp_path) -> None:
    event_id = seed_small_problem(engine)
    run_id, result = generate_and_persist_schedule(
        engine,
        event_id,
        SchedulingConfiguration(event_id=event_id, time_limit_seconds=10),
    )
    assert result.status in {"optimal", "feasible"}
    bundle = export_schedule_bundle(engine, run_id, tmp_path)
    assert bundle.student_pdf_count == 8
    assert bundle.attendance_pdf_count > 0
    assert (bundle.root / "master_schedule.csv").exists()
    assert (bundle.root / "seminar_day_schedule.xlsx").exists()
    assert (bundle.root / "assignment_audit.csv").exists()
    with zipfile.ZipFile(bundle.archive_path) as archive:
        names = archive.namelist()
    assert "master_schedule.csv" in names
    assert any(name.startswith("student_schedules/") and name.endswith(".pdf") for name in names)


@pytest.mark.parametrize("similar_title", ["Robotics/Lab", "robotics/lab"])
def test_similar_titles_keep_separate_attendance_lists(engine, tmp_path, similar_title) -> None:
    event_id = seed_small_problem(engine)
    run_id, _ = generate_and_persist_schedule(
        engine,
        event_id,
        SchedulingConfiguration(event_id=event_id, time_limit_seconds=10),
    )
    with session_scope(engine) as session:
        used = select(Assignment.seminar_session_id).where(Assignment.run_id == run_id)
        sessions = session.scalars(
            select(SeminarSession).where(SeminarSession.id.in_(used)).order_by(SeminarSession.id)
        ).all()
        first, second, third = [
            item for item in sessions if item.block_id == sessions[0].block_id
        ][:3]
        first.seminar.title = "Robotics Lab"
        # The spare name for the third seminar is the usual name of the second.
        second.seminar.title = f"Robotics Lab {third.id}"
        third.seminar.title = similar_title

    bundle = export_schedule_bundle(engine, run_id, tmp_path)
    with zipfile.ZipFile(bundle.archive_path) as archive:
        lists = [name for name in archive.namelist() if name.startswith("attendance/")]
    # Windows and macOS treat names that differ only in capital letters as the same file.
    names = {name.lower() for name in lists if name.endswith(".pdf")}
    assert len(names) == bundle.attendance_pdf_count


def test_pdf_text_keeps_names_readable() -> None:
    assert pdf_text("Zoë Nguyễn") == "Zoë Nguyen"
    assert pdf_text("Women’s History – Łukasz") == "Women's History - Lukasz"
