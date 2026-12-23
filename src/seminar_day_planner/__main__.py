from __future__ import annotations

import argparse
from dataclasses import replace

from nicegui import ui

from seminar_day_planner.config import DEFAULT_PASSWORD, Settings
from seminar_day_planner.database import apply_migrations, create_database_engine, session_scope
from seminar_day_planner.database.repository import ensure_default_event
from seminar_day_planner.demo import clear_demo_database, seed_demo_data
from seminar_day_planner.types import EventConfiguration
from seminar_day_planner.ui import ApplicationContext, register_pages


def build_argument_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m seminar_day_planner", description="Run the Seminar Day Planner."
    )
    parser.add_argument(
        "--demo",
        nargs="?",
        const="loaded",
        choices=("loaded", "empty"),
        help="Run a fresh demo that never touches real data. "
        "'--demo' starts with fictional data loaded. "
        "'--demo empty' starts blank so you can upload the files in demo/.",
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Start the server without opening a browser window.",
    )
    parser.add_argument("--host", help="Override HOST from .env.")
    parser.add_argument("--port", type=int, help="Override PORT from .env.")
    return parser


def print_welcome(settings: Settings) -> None:
    base = f"http://{'127.0.0.1' if settings.host == '0.0.0.0' else settings.host}:{settings.port}"
    default_password = settings.staff_password == DEFAULT_PASSWORD
    password = DEFAULT_PASSWORD if default_password else "the STAFF_PASSWORD in your .env"
    print(f"\nSeminar Day Planner{' (demo)' if settings.demo else ''}")
    print(f"  Staff pages:    {base}/staff/login  (password: {password})")
    print(f"  Student form:   {base}/submit")
    print("  Press Ctrl+C to stop.\n", flush=True)


def main() -> None:
    parser = build_argument_parser()
    arguments = parser.parse_args()
    try:
        settings = Settings.from_environment()
        settings = replace(
            settings,
            host=arguments.host or settings.host,
            port=arguments.port or settings.port,
        )
        if arguments.demo:
            settings = settings.for_demo()
        settings.validate_for_startup()
    except ValueError as error:
        parser.exit(2, f"Could not start: {error}\n")

    settings.prepare_runtime_directories()
    if settings.demo:
        clear_demo_database(settings.database_path)
    engine = create_database_engine(settings.database_path)
    apply_migrations(engine, settings.migrations_root)
    with session_scope(engine) as session:
        event = ensure_default_event(
            session,
            EventConfiguration(name=settings.event_name, school_name=settings.school_name),
        )
        event.name = settings.event_name
        event.school_name = settings.school_name
        event_id = event.id
        if arguments.demo == "loaded":
            seed_demo_data(session)

    register_pages(ApplicationContext(settings=settings, engine=engine, event_id=event_id))
    print_welcome(settings)
    ui.run(
        title="Seminar Day Planner",
        host=settings.host,
        port=settings.port,
        storage_secret=settings.session_secret,
        reload=False,
        show="/staff/login" if not arguments.no_browser else False,
        show_welcome_message=False,
        favicon="📘",
    )


if __name__ in {"__main__", "__mp_main__"}:
    main()
