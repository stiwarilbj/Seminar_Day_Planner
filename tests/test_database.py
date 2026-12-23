from __future__ import annotations

import pytest
from sqlalchemy import text

from seminar_day_planner.database import apply_migrations, session_scope
from seminar_day_planner.database.repository import (
    ensure_default_event,
    latest_schedule_run,
    list_seminars,
    remove_seminar,
    upsert_seminar,
)
from seminar_day_planner.scheduling.solver import generate_and_persist_schedule
from seminar_day_planner.types import SchedulingConfiguration, SeminarImportRow
from tests.test_solver import seed_small_problem


def test_migrations_are_idempotent(engine, migrations_root) -> None:
    assert apply_migrations(engine, migrations_root) == []
    with engine.connect() as connection:
        versions = connection.execute(text("SELECT version FROM schema_migrations")).scalars().all()
    assert versions == ["001_initial"]


def test_foreign_keys_are_enabled(engine) -> None:
    with engine.connect() as connection:
        assert connection.execute(text("PRAGMA foreign_keys")).scalar_one() == 1


def test_default_event_has_four_blocks(engine) -> None:
    with session_scope(engine) as session:
        event = ensure_default_event(session)
        assert event.total_blocks == 4
        assert [block.position for block in event.blocks] == [1, 2, 3, 4]


def seminar_row(**changes) -> SeminarImportRow:
    values = {"title": "Robotics Lab", "presenter": "Presenter 0", "room": "Room 0"}
    return SeminarImportRow(**{**values, "capacity": 4, "periods": [1, 2, 3, 4], **changes})


def schedule(engine, event_id: int, **changes) -> str:
    configuration = SchedulingConfiguration(event_id=event_id, time_limit_seconds=10, **changes)
    return generate_and_persist_schedule(engine, event_id, configuration)[1].status


def test_period_can_be_removed_after_a_schedule_exists(engine) -> None:
    event_id = seed_small_problem(engine)
    schedule(engine, event_id)
    with session_scope(engine) as session:
        assert latest_schedule_run(session, event_id) is not None
        upsert_seminar(session, event_id, seminar_row(periods=[1, 2]))
    with session_scope(engine) as session:
        assert latest_schedule_run(session, event_id) is None
        robotics = next(r for r in list_seminars(session, event_id) if r["title"] == "Robotics Lab")
        assert robotics["periods"] == [1, 2]


def test_renaming_a_seminar_does_not_create_a_second_one(engine) -> None:
    event_id = seed_small_problem(engine)
    with session_scope(engine) as session:
        rows = list_seminars(session, event_id)
        robotics = next(row for row in rows if row["title"] == "Robotics Lab")
        upsert_seminar(session, event_id, seminar_row(title="Robotics"), seminar_id=robotics["id"])
        titles = [row["title"] for row in list_seminars(session, event_id)]
        assert len(titles) == len(rows)
        assert "Robotics" in titles and "Robotics Lab" not in titles
        with pytest.raises(ValueError, match="already named"):
            upsert_seminar(
                session, event_id, seminar_row(title="Mock Trial"), seminar_id=robotics["id"]
            )


def test_removed_seminar_is_hidden_until_imported_again(engine) -> None:
    event_id = seed_small_problem(engine)
    with session_scope(engine) as session:
        remove_seminar(session, list_seminars(session, event_id)[0]["id"])
        assert len(list_seminars(session, event_id)) == 3
        upsert_seminar(session, event_id, seminar_row(title="Climate Science"))
        assert len(list_seminars(session, event_id)) == 4


def test_failed_run_does_not_hide_the_last_good_schedule(engine) -> None:
    event_id = seed_small_problem(engine)
    assert schedule(engine, event_id) in {"optimal", "feasible"}
    assert schedule(engine, event_id, maximum_seminar_size=1) == "invalid"
    with session_scope(engine) as session:
        assert latest_schedule_run(session, event_id).status in {"optimal", "feasible"}
