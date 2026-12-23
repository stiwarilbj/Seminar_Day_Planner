from __future__ import annotations

from nicegui import run, ui

from seminar_day_planner.database.engine import session_scope
from seminar_day_planner.database.repository import (
    event_counts,
    latest_schedule_run,
    schedule_rows,
)
from seminar_day_planner.ingestion.parsers import parse_scheduling_rule
from seminar_day_planner.scheduling.solver import (
    generate_and_persist_schedule,
    load_scheduling_problem,
    preflight_schedule,
)
from seminar_day_planner.types import SchedulingConfiguration
from seminar_day_planner.ui.app import ApplicationContext
from seminar_day_planner.ui.theme import (
    labeled_field,
    metric_strip,
    require_staff,
    satisfaction_bar,
    staff_shell,
)


def register_builder_page(context: ApplicationContext) -> None:
    @ui.page("/staff/builder")
    def builder_page() -> None:
        if not require_staff():
            return
        with session_scope(context.engine) as session:
            counts = event_counts(session, context.event_id)
            latest = latest_schedule_run(session, context.event_id)
            schedule = schedule_rows(session, latest.id) if latest else []
            preflight = preflight_schedule(
                load_scheduling_problem(session, context.event_id),
                SchedulingConfiguration(event_id=context.event_id),
            )

        parsed_settings: dict[str, bool] = {
            "balance_lunch": True,
            "prioritize_seniors": False,
            "prioritize_earlier_submissions": False,
        }
        controls: dict[str, object] = {}

        async def generate_schedule() -> None:
            button = controls["generate"]
            button.set_enabled(False)
            button.props(add="loading")
            progress = ui.notification(
                "Building the schedule. This takes seconds for a small school and up to a "
                "minute for a large one.",
                type="ongoing",
                timeout=None,
            )
            try:
                max_value = controls["maximum"].value
                configuration = SchedulingConfiguration(
                    event_id=context.event_id,
                    required_seminars=3,
                    lunch_blocks=(2, 3),
                    maximum_seminar_size=int(max_value) if max_value else None,
                    prioritize_seniors=parsed_settings.get("prioritize_seniors", False),
                    prioritize_earlier_submissions=parsed_settings.get(
                        "prioritize_earlier_submissions", False
                    ),
                    balance_lunch=True,
                    random_seed=42,
                    time_limit_seconds=45,
                )
                run_id, result = await run.io_bound(
                    generate_and_persist_schedule,
                    context.engine,
                    context.event_id,
                    configuration,
                )
            except Exception as error:
                progress.dismiss()
                ui.notify(str(error), type="negative", multi_line=True)
                button.props(remove="loading")
                button.set_enabled(True)
                return
            progress.dismiss()
            button.props(remove="loading")
            button.set_enabled(True)
            if result.status in {"optimal", "feasible"}:
                ui.notify(f"Schedule run {run_id} is ready.", type="positive")
                ui.navigate.to("/staff/results")
            else:
                message = " ".join(result.diagnostics.errors) or "No schedule was found."
                ui.notify(message, type="negative", multi_line=True, timeout=10000)

        def actions() -> None:
            generate = ui.button(
                "Generate schedule", icon="play_arrow", on_click=generate_schedule
            ).props("no-caps unelevated").classes("primary-btn")
            controls["generate"] = generate

        with staff_shell(
            context,
            "builder",
            "Build the seminar schedule",
            "Check your data, set the rules, and make a fair schedule.",
            actions,
        ):
            metric_strip(counts["students"], counts["seminars"])
            with ui.element("div").classes("two-column"):
                with ui.column().classes("open-surface section-pad gap-4"):
                    ui.label("Scheduling rules").classes("section-title")
                    with ui.element("div").classes("form-grid"):
                        with ui.column().classes("gap-1"):
                            labeled_field("Periods")
                            ui.select(["4 periods"], value="4 periods").props(
                                "outlined"
                            ).classes("w-full")
                        with ui.column().classes("gap-1"):
                            labeled_field("Lunch pattern")
                            ui.select(
                                ["Balanced in periods 2 and 3"],
                                value="Balanced in periods 2 and 3",
                            ).props("outlined").classes("w-full")
                        with ui.column().classes("gap-1"):
                            labeled_field("Maximum seminar size (optional)")
                            maximum = ui.number(
                                placeholder="Blank uses each capacity", min=1, max=500
                            ).props("outlined clearable").classes("w-full")
                            controls["maximum"] = maximum
                        with ui.column().classes("gap-1"):
                            labeled_field("Priority order")
                            ui.select(
                                ["1st choice, 2nd, 3rd, 4th, 5th, 6th"],
                                value="1st choice, 2nd, 3rd, 4th, 5th, 6th",
                            ).props("outlined").classes("w-full")
                    with ui.column().classes("w-full gap-1"):
                        labeled_field("Extra rule (optional)")
                        rule_input = ui.textarea(
                            placeholder="Example: prioritize seniors and earlier submissions"
                        ).props("outlined rows=3").classes("w-full")
                        rule_status = ui.label("").classes("section-copy")

                        def apply_rule() -> None:
                            settings, warnings = parse_scheduling_rule(str(rule_input.value or ""))
                            if warnings:
                                rule_status.set_text(
                                    warnings[0] + " Nothing was applied."
                                )
                                rule_status.classes(replace="validation-message")
                                return
                            parsed_settings.update(settings)
                            applied = [key.replace("_", " ") for key, enabled in settings.items() if enabled]
                            rule_status.set_text("Applied: " + ", ".join(applied) + ".")
                            rule_status.classes(replace="section-copy status-ok")

                        ui.button("Apply rule", on_click=apply_rule).props(
                            "no-caps unelevated"
                        ).classes("primary-btn self-start")

                with ui.column().classes("open-surface section-pad gap-4"):
                    ui.label("Run preview").classes("section-title")
                    ui.label("Preference satisfaction (based on the last run)").classes(
                        "field-label"
                    )
                    satisfaction_bar(latest.satisfaction if latest else None)
                    ui.separator().classes("bg-[#cddff5]")
                    ui.label("Setup check").classes("field-label")
                    problems = preflight.errors + preflight.warnings
                    for problem in problems[:5] or ["Ready to generate. No conflicts found."]:
                        with ui.row().classes("w-full items-center gap-2 no-wrap"):
                            ui.icon(
                                "warning" if problems else "check_circle", size="18px"
                            ).classes("status-warning" if problems else "status-ok")
                            ui.label(problem).classes("text-[12px]")
                    if len(problems) > 5:
                        ui.label(f"And {len(problems) - 5} more.").classes("section-copy")
                    if problems:
                        ui.link("Open seminars", "/staff/seminars").classes(
                            "text-[12px] text-[#0756c9]"
                        )
                    ui.separator().classes("bg-[#cddff5]")
                    ui.label("Action checklist").classes("field-label")
                    checklist = (
                        (counts["students"] > 0, "Student choices are imported"),
                        (preflight.is_ready, "Rooms, presenters, and seats fit"),
                        (latest is not None, "Schedule generated. Export it from Results"),
                    )
                    for ready, label in checklist:
                        with ui.row().classes("items-center gap-2"):
                            ui.icon(
                                "check_circle" if ready else "radio_button_unchecked",
                                size="16px",
                            ).classes("status-ok" if ready else "text-[#9aabc2]")
                            ui.label(label).classes("text-[12px] text-[#344c73]")

            with ui.column().classes("open-surface overflow-hidden gap-0"):
                with ui.row().classes("table-header"):
                    with ui.row().classes("items-center gap-3"):
                        ui.label("Latest schedule").classes("section-title")
                        ui.label(
                            f"{len(schedule)} students"
                        ).classes("section-copy")
                    search = ui.input(placeholder="Filter students").props(
                        "outlined dense clearable debounce=250"
                    ).classes("w-[210px] max-w-full")
                columns = [
                    {"name": "student", "label": "Student", "field": "student", "align": "left"},
                    {"name": "grade", "label": "Grade", "field": "grade", "align": "left"},
                    {"name": "period_1", "label": "Period 1", "field": "period_1", "align": "left"},
                    {"name": "period_2", "label": "Period 2", "field": "period_2", "align": "left"},
                    {"name": "period_3", "label": "Period 3", "field": "period_3", "align": "left"},
                    {"name": "period_4", "label": "Period 4", "field": "period_4", "align": "left"},
                ]
                if schedule:
                    table = ui.table(
                        columns=columns,
                        rows=schedule,
                        row_key="student_id",
                        pagination={"rowsPerPage": 8},
                    ).props("flat bordered separator='cell'").classes("data-table")
                    table.bind_filter_from(search, "value")
                else:
                    with ui.column().classes("w-full items-center py-10 gap-2"):
                        ui.icon("calendar_month", size="34px").classes("text-[#9aabc2]")
                        ui.label("Generate a schedule to see student assignments here.").classes(
                            "section-copy"
                        )
