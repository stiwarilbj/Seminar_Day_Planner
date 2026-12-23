from __future__ import annotations

from nicegui import events, ui

from seminar_day_planner.database.engine import session_scope
from seminar_day_planner.database.repository import list_seminars
from seminar_day_planner.ingestion.parsers import parse_natural_language, parse_upload
from seminar_day_planner.ingestion.service import confirm_import_batch, stage_import_batch
from seminar_day_planner.types import ImportPreview
from seminar_day_planner.ui.app import ApplicationContext
from seminar_day_planner.ui.theme import require_staff, staff_shell

TEXT_EXAMPLES = {
    "student": "Maya Anderson, grade 12, maya@student.example.test, wants Robotics Lab, "
    "then Film Scoring, then Climate Science",
    "seminar": "Robotics Lab with Mr. Harris in Engineering 201, capacity 18, periods 1, 2, 3, 4",
}
TEMPLATES = {"student": "form_responses_template.csv", "seminar": "seminars_template.csv"}


def register_imports_page(context: ApplicationContext) -> None:
    @ui.page("/staff/imports")
    def imports_page() -> None:
        if not require_staff():
            return
        with session_scope(context.engine) as session:
            known_seminars = [row["title"] for row in list_seminars(session, context.event_id)]

        state: dict[str, object] = {
            "source": "files",
            "target": "student" if known_seminars else "seminar",
            "issues_only": False,
            "preview": None,
            "batch_id": None,
            "filename": None,
        }
        controls: dict[str, object] = {}

        def confirm_rows() -> None:
            batch_id = state.get("batch_id")
            preview = state.get("preview")
            if not batch_id or not isinstance(preview, ImportPreview):
                ui.notify("Parse or upload data before confirming.", type="warning")
                return
            if preview.error_count:
                ui.notify("Fix every error before confirming.", type="negative")
                return
            try:
                with session_scope(context.engine) as session:
                    count, warnings = confirm_import_batch(session, int(batch_id))
            except Exception as error:
                ui.notify(str(error), type="negative", multi_line=True)
                return
            ui.notify(
                f"Saved {count} rows" + (f" with {warnings} reviewed warnings." if warnings else "."),
                type="positive",
            )
            saved_seminars = state["target"] == "seminar"
            ui.navigate.to("/staff/imports" if saved_seminars else "/staff/builder")

        def actions() -> None:
            confirm = ui.button(
                "Confirm rows", icon="check", on_click=confirm_rows
            ).props("no-caps unelevated").classes("primary-btn")
            confirm.set_enabled(False)
            controls["confirm"] = confirm
            ui.button(
                "Cancel import",
                on_click=lambda: ui.navigate.to("/staff/overview"),
                color=None,
            ).props("no-caps unelevated").classes("secondary-btn")

        def store_preview(preview: ImportPreview, filename: str | None = None) -> None:
            with session_scope(context.engine) as session:
                batch = stage_import_batch(
                    session,
                    context.event_id,
                    preview,
                    filename=filename,
                )
                batch_id = batch.id
            state["preview"] = preview
            state["batch_id"] = batch_id
            state["filename"] = filename
            confirm = controls.get("confirm")
            if confirm is not None:
                confirm.set_text(f"Confirm {preview.ready_count} rows")
                confirm.set_enabled(preview.error_count == 0 and preview.ready_count > 0)
            state["issues_only"] = False
            render_steps.refresh()
            render_review.refresh()
            render_summary.refresh()

        def parse_text_action() -> None:
            try:
                text = str(getattr(state.get("text_input"), "value", "") or "")
                if not text.strip():
                    ui.notify("Type or paste at least one line first.", type="warning")
                    return
                preview = parse_natural_language(
                    text,
                    state["target"],
                    known_seminars if state["target"] == "student" else None,
                )
                store_preview(preview)
            except Exception as error:
                ui.notify(str(error), type="negative", multi_line=True)

        async def handle_upload(event: events.UploadEventArguments) -> None:
            filename = event.file.name
            try:
                content = await event.file.read()
                preview = parse_upload(filename, content, state["target"], known_seminars)
                store_preview(preview, filename)
            except Exception as error:
                ui.notify(str(error), type="negative", multi_line=True, timeout=10000)

        def select_source(source: str) -> None:
            state["source"] = source
            render_source.refresh()

        def select_target(value: str) -> None:
            state["target"] = value
            state["preview"] = None
            state["batch_id"] = None
            state["filename"] = None
            confirm = controls.get("confirm")
            if confirm is not None:
                confirm.set_text("Confirm rows")
                confirm.set_enabled(False)
            render_source.refresh()
            render_steps.refresh()
            render_review.refresh()
            render_summary.refresh()

        def show_issues_only(value: bool) -> None:
            state["issues_only"] = value
            render_review.refresh()

        @ui.refreshable
        def render_steps() -> None:
            current = 2 if state["preview"] else 1
            with ui.row().classes("step-row no-wrap"):
                for index, label in enumerate(("Upload", "Review", "Confirm"), start=1):
                    with ui.row().classes("step active" if index == current else "step"):
                        ui.label(str(index)).classes("step-number")
                        ui.label(label)
                    if index < 3:
                        ui.element("span").classes("step-line")

        @ui.refreshable
        def render_source() -> None:
            source = str(state["source"])
            target = str(state["target"])
            with ui.column().classes("open-surface section-pad gap-4"):
                with ui.row().classes("w-full justify-between items-center gap-4 flex-wrap"):
                    ui.label("Import source").classes("section-title")
                    ui.toggle(
                        {"student": "Students", "seminar": "Seminars"},
                        value=state["target"],
                        on_change=lambda event: select_target(event.value),
                    ).props("no-caps unelevated")
                if target == "student" and not known_seminars:
                    with ui.row().classes("validation-message !text-[13px]"):
                        ui.icon("warning_amber", size="18px")
                        ui.label("Import seminars first. Student choices are matched to them.")
                with ui.row().classes("source-switcher no-wrap"):
                    sources = (
                        ("files", "CSV, ZIP, Excel", "table_view"),
                        ("json", "JSON", "data_object"),
                        ("sqlite", "SQLite", "database"),
                        ("text", "Paste text", "description"),
                    )
                    for key, label, icon in sources:
                        ui.button(
                            label,
                            icon=icon,
                            on_click=lambda key=key: select_source(key),
                            color=None,
                        ).props("no-caps unelevated").classes(
                            "source-button" + (" selected" if source == key else "")
                        )
                if source == "text":
                    ui.label(f"One record per line. Example: {TEXT_EXAMPLES[target]}").classes(
                        "section-copy"
                    )
                    text_input = ui.textarea(
                        value=TEXT_EXAMPLES[target] if context.settings.demo else ""
                    ).props(
                        "outlined rows=7 aria-label='Natural-language import text'"
                    ).classes("w-full")
                    state["text_input"] = text_input
                    with ui.row().classes("gap-3"):
                        ui.button("Parse text", icon="play_arrow", on_click=parse_text_action).props(
                            "no-caps unelevated"
                        ).classes("primary-btn")
                        ui.button(
                            "Choose another source",
                            on_click=lambda: select_source("files"),
                            color=None,
                        ).props("no-caps unelevated").classes("secondary-btn")
                else:
                    accepted = {
                        "files": ".csv,.zip,.tsv,.xlsx,.xlsm",
                        "json": ".json",
                        "sqlite": ".db,.sqlite,.sqlite3",
                    }.get(source, ".csv")
                    ui.upload(
                        label=f"Upload your {target}s file",
                        on_upload=handle_upload,
                        auto_upload=True,
                        max_file_size=10_000_000,
                        on_rejected=lambda: ui.notify(
                            "That file type or size is not supported here (10 MB limit).",
                            type="negative",
                        ),
                    ).props(f"accept='{accepted}' flat bordered").classes("w-full")
                    source_copy = {
                        "files": (
                            "Upload the file Google Forms downloads (.csv or .csv.zip) exactly as is."
                            if target == "student"
                            else "Upload your filled-in seminars template, as CSV or Excel."
                        ),
                        "json": "Use a list of objects or a students or seminars array.",
                        "sqlite": "Reads the students or seminars table, or the first table in the file.",
                    }
                    ui.label(source_copy[source]).classes("section-copy")
                    if source == "files":
                        ui.button(
                            f"Download {target}s template",
                            icon="download",
                            on_click=lambda: ui.download.file(
                                context.settings.project_root / "templates" / TEMPLATES[target]
                            ),
                            color=None,
                        ).props("no-caps unelevated").classes("secondary-btn self-start")

        @ui.refreshable
        def render_review() -> None:
            preview = state.get("preview")
            with ui.column().classes("open-surface overflow-hidden gap-0"):
                with ui.row().classes("table-header"):
                    with ui.column().classes("gap-0"):
                        ui.label(
                            "Review parsed students"
                            if state["target"] == "student"
                            else "Review parsed seminars"
                        ).classes("section-title")
                        if isinstance(preview, ImportPreview):
                            ui.label(
                                f"{preview.ready_count} ready, {preview.warning_count} warning, "
                                f"{preview.error_count} error"
                            ).classes("section-copy")
                        else:
                            ui.label("Parse or upload data to begin review.").classes("section-copy")
                    if isinstance(preview, ImportPreview):
                        ui.checkbox(
                            "Issues only",
                            value=bool(state["issues_only"]),
                            on_change=lambda event: show_issues_only(event.value),
                        ).classes("text-[12px]")
                if not isinstance(preview, ImportPreview):
                    with ui.column().classes("w-full items-center py-12 gap-2"):
                        ui.icon("table_rows", size="34px").classes("text-[#9aabc2]")
                        ui.label("No rows to review yet.").classes("section-copy")
                    return

                shown = [
                    row for row in preview.rows if row.messages or not state["issues_only"]
                ]
                row_column = {"name": "row", "label": "Row", "field": "row", "align": "left"}
                note_column = {
                    "name": "messages",
                    "label": "Review note",
                    "field": "messages",
                    "align": "left",
                    "style": "min-width: 230px",
                }
                if state["target"] == "student":
                    columns = [
                        row_column,
                        {"name": "status", "label": "Status", "field": "status", "align": "left"},
                        {"name": "full_name", "label": "Student", "field": "full_name", "align": "left"},
                        note_column,
                        {"name": "email", "label": "Email", "field": "email", "align": "left"},
                        {"name": "grade", "label": "Grade", "field": "grade", "align": "left"},
                        {"name": "choice_1", "label": "Choice 1", "field": "choice_1", "align": "left"},
                        {"name": "choice_2", "label": "Choice 2", "field": "choice_2", "align": "left"},
                        {"name": "choice_3", "label": "Choice 3", "field": "choice_3", "align": "left"},
                    ]
                    rows = []
                    for row in shown:
                        data = row.normalized_data
                        preferences = data.get("preferences", [])
                        rows.append(
                            {
                                "row": row.row_number,
                                "status": row.status.title(),
                                "full_name": data.get("full_name", "Needs attention"),
                                "email": data.get("email", ""),
                                "grade": data.get("grade", ""),
                                "choice_1": preferences[0] if preferences else "",
                                "choice_2": preferences[1] if len(preferences) > 1 else "",
                                "choice_3": preferences[2] if len(preferences) > 2 else "",
                                "messages": " ".join(row.messages),
                            }
                        )
                else:
                    columns = [
                        row_column,
                        {"name": "status", "label": "Status", "field": "status", "align": "left"},
                        {"name": "title", "label": "Seminar", "field": "title", "align": "left"},
                        note_column,
                        {"name": "presenter", "label": "Presenter", "field": "presenter", "align": "left"},
                        {"name": "room", "label": "Room", "field": "room", "align": "left"},
                        {"name": "capacity", "label": "Capacity", "field": "capacity", "align": "left"},
                        {"name": "periods", "label": "Periods", "field": "periods", "align": "left"},
                    ]
                    rows = [
                        {
                            "row": row.row_number,
                            "status": row.status.title(),
                            "title": row.normalized_data.get("title", "Needs attention"),
                            "presenter": row.normalized_data.get("presenter", ""),
                            "room": row.normalized_data.get("room", ""),
                            "capacity": row.normalized_data.get("capacity", ""),
                            "periods": ", ".join(
                                str(item) for item in row.normalized_data.get("periods", [])
                            ),
                            "messages": " ".join(row.messages),
                        }
                        for row in shown
                    ]
                ui.table(
                    columns=columns,
                    rows=rows,
                    row_key="row",
                    pagination={"rowsPerPage": 25},
                ).props("flat bordered wrap-cells separator='cell'").classes("data-table")

        @ui.refreshable
        def render_summary() -> None:
            preview = state.get("preview")
            with ui.column().classes("summary-rail gap-0"):
                with ui.column().classes("summary-block"):
                    ui.label("Import check").classes("section-title")
                with ui.column().classes("summary-block"):
                    ui.label("File").classes("summary-label")
                    with ui.row().classes("summary-line"):
                        ui.icon("description", size="22px")
                        ui.label(
                            str(state["filename"] or "Nothing uploaded yet")
                            if state["source"] != "text"
                            else "Pasted text"
                        ).classes("break-all")
                with ui.column().classes("summary-block"):
                    ui.label("Ready to save").classes("summary-label")
                    ready = preview.ready_count if isinstance(preview, ImportPreview) else 0
                    with ui.row().classes("summary-line"):
                        ui.icon("groups", size="22px").classes("text-[#0864e8]")
                        ui.label(
                            f"{ready} {'students' if state['target'] == 'student' else 'seminars'}"
                        )
                if isinstance(preview, ImportPreview) and preview.field_mappings:
                    with ui.column().classes("summary-block"):
                        ui.label("Matched fields").classes("summary-label")
                        for source, target in list(preview.field_mappings.items())[:12]:
                            with ui.row().classes("summary-line w-full"):
                                ui.label(source).classes("truncate max-w-[105px]")
                                ui.icon("arrow_forward", size="14px").classes("text-[#9aabc2]")
                                ui.label(target).classes(
                                    "font-semibold" if target != "ignored" else "status-warning"
                                )
                with ui.column().classes("summary-block"):
                    ui.label("Needs attention").classes("summary-label")
                    errors = preview.error_count if isinstance(preview, ImportPreview) else 0
                    warnings = preview.warning_count if isinstance(preview, ImportPreview) else 0
                    with ui.row().classes("summary-line"):
                        ui.icon("error_outline", size="19px").classes("status-error")
                        ui.label(f"{errors} errors")
                    with ui.row().classes("summary-line"):
                        ui.icon("warning_amber", size="19px").classes("status-warning")
                        ui.label(f"{warnings} warnings")
                with ui.column().classes("summary-block"):
                    ui.label("Importing again").classes("summary-label")
                    ui.label(
                        "A student with the same email, or a seminar with the same title, "
                        "is updated instead of added twice."
                    ).classes("section-copy")
                with ui.column().classes("summary-block !border-b-0"):
                    with ui.row().classes("summary-line"):
                        ui.icon("info_outline", size="18px")
                        ui.label("Nothing is saved until you confirm.")

        with staff_shell(
            context,
            "imports",
            "Bring in your data",
            "Import students or seminars, check what we found, then save it.",
            actions,
        ):
            render_steps()
            with ui.element("div").classes("import-layout"):
                with ui.column().classes("w-full gap-4 min-w-0"):
                    render_source()
                    render_review()
                render_summary()
