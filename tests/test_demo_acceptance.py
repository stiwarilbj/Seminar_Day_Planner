from __future__ import annotations

from seminar_day_planner.database import session_scope
from seminar_day_planner.demo import DEMO_ROOT, clear_demo_database, seed_demo_data
from seminar_day_planner.ingestion.parsers import parse_upload
from seminar_day_planner.scheduling.solver import generate_and_persist_schedule, validate_schedule
from seminar_day_planner.types import SchedulingConfiguration


def test_248_student_demo_acceptance(engine) -> None:
    with session_scope(engine) as session:
        event_id = seed_demo_data(session)
    run_id, result = generate_and_persist_schedule(
        engine,
        event_id,
        SchedulingConfiguration(event_id=event_id, time_limit_seconds=45),
    )
    assert result.status in {"optimal", "feasible"}
    assert result.satisfaction["students_total"] == 248
    assert abs(
        result.satisfaction["lunch_block_2"] - result.satisfaction["lunch_block_3"]
    ) <= 1
    with session_scope(engine) as session:
        assert validate_schedule(session, run_id) == []


def test_demo_responses_show_the_three_review_warnings_in_the_readme() -> None:
    seminars = parse_upload("s.csv", (DEMO_ROOT / "seminars.csv").read_bytes(), "seminar")
    known = [row.normalized_data["title"] for row in seminars.rows]
    content = (DEMO_ROOT / "form_responses.csv").read_bytes()
    preview = parse_upload("r.csv", content, "student", known)
    assert (len(seminars.rows), seminars.error_count) == (18, 0)
    assert (len(preview.rows), preview.warning_count, preview.error_count) == (249, 3, 0)


def test_templates_import_cleanly() -> None:
    templates = DEMO_ROOT.parent / "templates"
    for filename, target in (
        ("seminars_template.csv", "seminar"),
        ("form_responses_template.csv", "student"),
    ):
        preview = parse_upload(filename, (templates / filename).read_bytes(), target)
        assert preview.error_count == 0
        assert "ignored" not in preview.field_mappings.values()


def test_clear_demo_database_only_removes_the_demo_files(tmp_path) -> None:
    for name in ("demo.db", "demo.db-wal", "demo.db-shm", "seminar_day.db"):
        (tmp_path / name).write_text("x")
    clear_demo_database(tmp_path / "demo.db")
    assert [path.name for path in tmp_path.iterdir()] == ["seminar_day.db"]
