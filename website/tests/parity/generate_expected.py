"""Record what the Python app does, so the website can be tested against it.

Run from the repository root, with the app installed:

    python website/tests/parity/generate_expected.py

CI runs this too and fails if expected.json changes, so the app and website cannot drift apart.
"""

from __future__ import annotations

import json
import random
from datetime import UTC, datetime, timedelta
from pathlib import Path

from seminar_day_planner.config import PROJECT_ROOT
from seminar_day_planner.exports.bundle import pdf_text, safe_filename
from seminar_day_planner.ingestion.parsers import (
    _closest_seminar,
    _parse_datetime,
    _parse_grade,
    _parse_periods,
    parse_natural_language,
    parse_scheduling_rule,
    parse_upload,
    preference_rank,
)
from seminar_day_planner.scheduling.solver import (
    SchedulingProblem,
    SchedulingSession,
    SchedulingStudent,
    preflight_schedule,
    solve_schedule,
)
from seminar_day_planner.types import ImportPreview, SchedulingConfiguration

OUTPUT = Path(__file__).with_name("expected.json")
DEMO = PROJECT_ROOT / "demo"
TITLES = [
    row.normalized_data["title"]
    for row in parse_upload("s.csv", (DEMO / "seminars.csv").read_bytes(), "seminar").rows
]
STUDENT_KEYS = {
    "full_name": "fullName",
    "email": "email",
    "grade": "grade",
    "preferences": "preferences",
    "submitted_at": "submittedAt",
}

FILES = {
    "legacy column order": (
        "a.csv",
        "student",
        "Timestamp,Name,Grade,Email,Pref 1,Pref 2,Pref 3\n"
        "2026-08-01T08:00:00Z,Maya Anderson,12,maya@example.test,Robotics Lab,Film Scoring,Mock Trial\n",
    ),
    "google forms": (
        "a.csv",
        "student",
        '"Timestamp","Email Address","Full name","Grade","1st choice","2nd choice"\r\n'
        '"2026/10/05 8:00:12 AM EDT","Maya@Example.test","Maya Anderson","12","Robotics Lab","film scoring"\r\n'
        '"2026/10/05 1:09:46 PM GMT-5","liam@example.test","Liam ""Li"" Chen","Senior","Mock Trial","Robotic Labs"\r\n',
    ),
    "questions as headers": (
        "a.csv",
        "student",
        "Timestamp,Parent email,School email address,What is your full name?,What grade are you in?,Choice 1\n"
        "10/5/2026 8:00:12,parent@example.test,maya@example.test,Maya Anderson,12th grade,Robotics Lab\n",
    ),
    "split names, ids, and blank lines": (
        "a.csv",
        "student",
        "First name,Last name,Email,Grade,Student ID,Choice 1,Choice 2\n"
        "Maya,Anderson,maya@example.test,12,10234,Robotics Lab,\n"
        ",,,,,,\n\n"
        "Liam,,liam@example.test,11,10235,Mock Trial,\n",
    ),
    "common mistakes": (
        "a.csv",
        "student",
        "Timestamp,Name,Email,Grade,Choice 1,Choice 2\n"
        "yesterday,Maya A,maya@example.test,12,Robotics Lab,Film Scoring\n"
        ",Liam B,liam@example.test,11,Robotics Lab,Robotics Lab\n"
        ",Liam B,LIAM@example.test,11,Film Scoring,Robotics Lab\n"
        ",No Email,,11,Film Scoring,\n"
        ",Bad Email,nobody,11,Film Scoring,\n"
        ",Bad Grade,bad@example.test,8,Film Scoring,\n"
        ",No Choices,none@example.test,9,,\n"
        ",Odd Choice,odd@example.test,9,Underwater Basket Weaving,\n"
        ",Close Choice,close@example.test,9,Creative Code,Intro Architecture\n"
        ",X,short@example.test,9,Mock Trial,\n",
    ),
    "tabs and one choices column": (
        "a.tsv",
        "student",
        "Name\tEmail\tGrade\tPreferences\n"
        "Maya Anderson\tmaya@example.test\t12\tRobotics Lab, Film Scoring,Mock Trial\n",
    ),
    "semicolons and a quoted line break": (
        "a.txt",
        "student",
        'Name;Email;Grade;First choice;Second pick\n"Maya\nAnderson";maya@example.test;12;Robotics Lab;Mock Trial\n',
    ),
    "wrong type of file": (
        "a.csv",
        "student",
        'Title,Presenter,Room,Capacity,Periods\nRobotics Lab,Mr. H,201,18,"1,2"\n',
    ),
    "no rows": ("a.csv", "student", "Name,Email\n"),
    "unsupported file": ("notes.pdf", "student", ""),
    "seminars": (
        "a.csv",
        "seminar",
        "Title,Presenter,Room,Capacity,Periods,Description\n"
        'Robotics Lab,Mr. Harris,201,18,"1,2,3,4",\n'
        "Film Scoring,Mr. Chen,202,18.0,2-4,Music\n"
        "Mock Trial,Ms. Lewis,203,18,all,\n"
        "Late Show,Ms. Late,204,18,5,\n"
        "No Seats,Ms. Zero,205,0,1,\n"
        "Words,Ms. Word,206,many,1,\n"
        "Too Many,Ms. Big,207,501,2 to 3,\n"
        "No Periods,Ms. None,208,20,,\n"
        ",Ms. Untitled,209,20,1,\n",
    ),
    "seminars with other headers": (
        "a.csv",
        "seminar",
        'Class Name,Teacher,Location,Max Students,Available Periods,Notes\nRobotics Lab,Mr. H,201,18,"4,1,1",x\n',
    ),
    "unquoted periods": (
        "a.csv",
        "seminar",
        "Title,Presenter,Room,Capacity,Periods\nRobotics Lab,Mr. Harris,201,18,1,2,3,4\n",
    ),
    "students as json": (
        "a.json",
        "student",
        '{"students": [{"Name": "Maya Anderson", "Email": "maya@example.test", "Grade": 12,'
        ' "preferences": ["Robotics Lab", "Film Scoring"]},'
        ' {"Name": "Liam", "Email": "liam@example.test", "Grade": 10, "Choice 2": "Mock Trial", "Choice 1": "Robotics Lab"}]}',
    ),
    "seminars as json": (
        "a.json",
        "seminar",
        '[{"title": "Robotics Lab", "presenter": "Mr. H", "room": 201, "capacity": 18, "periods": [1, 2]}]',
    ),
    "json rows": (
        "a.json",
        "seminar",
        '{"rows": [{"title": "Robotics Lab", "presenter": "Mr. H", "room": "201", "capacity": "18", "periods": "all"}]}',
    ),
    "json that is not a list": ("a.json", "seminar", '{"seminars": 3}'),
}

PASTED = {
    "student": "Maya Anderson, grade 12, maya@example.test, wants Robotics Lab, then Film Scoring, then Mock Trial\n"
    "\n"
    "Liam Chen, grade 9, wants Robotics Lab > Mock Trial\n"
    "Zoe Young, Grade 10, zoe@example.test prefers Coding Lab, Local Journalism\n"
    "this is not a student\n",
    "seminar": "Robotics Lab with Mr. Harris in Engineering 201, capacity 18, periods 1, 2, 3, 4\n"
    "Film Scoring with Mr. Chen in Music 120, capacity 16, period 2\n"
    "Robotics Lab in 201\n",
}

RULES = [
    "",
    "make it awesome",
    "balance lunch and skip breakfast",
    "Try to give seniors their first choice and keep lunch groups balanced.",
    "prioritize seniors and earlier submissions",
    "maximize first choices",
    "please try to",
    "Seniors first, submitted first",
]

HEADERS = [
    "Pref 1",
    "Preference_2",
    "Choice #3",
    "2nd choice",
    "What is your third seminar choice?",
    "Rank your seminars [4th choice]",
    "Grade",
    "Pick your top 3 choices",
    "Choice 0",
    "Pick 12",
    "SECOND PICK",
    "choice",
    "11th favorite choice",
    "Choice 123",
]

TIMES = [
    "2026/10/05 8:00:12 AM EDT",
    "2026/10/05 12:15:00 AM EST",
    "2026/10/05 12:15:00 PM PST",
    "2026/10/05 8:00:12 PM GMT-5",
    "2026/10/05 8:00:12 AM GMT+5:30",
    "10/5/2026 8:00:12",
    "10/5/2026 8:00",
    "10/5/2026",
    "2026-10-05",
    "2026-10-05 08:00:00",
    "2026-10-05T08:00:00Z",
    "2026-10-05T08:00:00+02:00",
    "2026-10-05T08:00:00.123456Z",
    "25/12/2026 9:30",
    "Oct 5, 2026 8:00 AM",
    "October 5, 2026",
    "yesterday",
    "13/13/2026",
    "2026-02-31",
    "2026/10/05 25:00:00",
    "banana 7",
]

GRADES = [
    "12",
    "12th grade",
    "Grade 12",
    "Senior",
    "11.0",
    "9th",
    "Freshman (9)",
    "8",
    "junior",
    "112",
    "",
]
PERIODS = [
    "1,2,3,4",
    "2-4",
    "2 to 4",
    "1 through 3",
    "all",
    "1 and 4",
    "4-2",
    "none",
    "1–2, 4",
    "10",
]
PDF_TEXTS = [
    "Zoë Nguyễn",
    "Women’s History – Łukasz",
    "“Quoted”…",
    "日本",
    "plain",
    "Đặng Œuvre • ı",
]
FILENAMES = ["Zoë Nguyễn", "../../etc/passwd", "a/b\\c", "...", "", "Mr. O'Brien & Co.", "x" * 120]


def convert_preview(preview: ImportPreview) -> dict:
    rows = []
    for row in preview.rows:
        data = None
        if row.status != "error":
            data = dict(row.normalized_data)
            if preview.target_type == "student":
                data = {new: data[old] for old, new in STUDENT_KEYS.items()}
                # Rows without a readable time get the current one, different on every run.
                submitted = datetime.fromisoformat(data["submittedAt"])
                if abs(datetime.now(UTC) - submitted) < timedelta(hours=1):
                    data["submittedAt"] = None
        rows.append(
            {
                "rowNumber": row.row_number,
                "status": row.status,
                "data": data,
                # The website words validation errors differently, so only warnings are compared.
                "messages": row.messages if row.status == "warning" else None,
            }
        )
    # The website leaves student IDs out on purpose: nothing in the planner uses them.
    columns = {k: "ignored" if v == "external_id" else v for k, v in preview.field_mappings.items()}
    return {"columns": columns, "rows": rows}


def attempt(function, *arguments) -> dict:
    try:
        return convert_preview(function(*arguments))
    except ValueError as error:
        return {"error": str(error)}


def record_imports() -> list[dict]:
    return [
        {
            "name": name,
            "filename": filename,
            "target": target,
            "content": content,
            **attempt(parse_upload, filename, content.encode(), target, TITLES),
        }
        for name, (filename, target, content) in FILES.items()
    ]


def record_text() -> list[dict]:
    return [
        {
            "target": target,
            "content": content,
            **attempt(parse_natural_language, content, target, TITLES),
        }
        for target, content in PASTED.items()
    ]


def record_matches() -> list[list]:
    """Misspell real titles in many ways and record the guess for each."""
    generator = random.Random(7)
    letters = "abcdefghijklmnopqrstuvwxyz "
    choices = ["Creative Code", "Coding", "Robots", "Marine", "Law", "Photo", "zzz", "Money", "Art"]
    for title in TITLES:
        for _ in range(8):
            text = list(title)
            for _ in range(generator.randint(1, 7)):
                position = generator.randrange(len(text))
                action = generator.choice(("drop", "swap", "add", "upper"))
                if action == "drop" and len(text) > 2:
                    del text[position]
                elif action == "swap":
                    text[position] = generator.choice(letters)
                elif action == "add":
                    text.insert(position, generator.choice(letters))
                else:
                    text[position] = text[position].upper()
            choices.append("".join(text))
        words = title.split()
        choices.append(" ".join(reversed(words)))
        choices.append(words[-1])
    return [[choice, _closest_seminar(choice, TITLES)] for choice in choices]


def attempt_time(text: str) -> str | None:
    try:
        moment = datetime.fromisoformat(_parse_datetime(text))
    except (ValueError, OverflowError):
        return None
    return moment.replace(microsecond=0).isoformat().replace("+00:00", "Z")


def random_problem(
    seed: int, student_count: int, seminar_count: int, spare: float
) -> SchedulingProblem:
    """Popular seminars, short lists, and few spare seats, so the solver has real trade-offs."""
    generator = random.Random(seed)
    offered = {
        seminar: [period for period in (1, 2, 3, 4) if generator.random() < 0.75] or [1]
        for seminar in range(1, seminar_count + 1)
    }
    for period in (1, 2, 3, 4):
        if sum(period in periods for periods in offered.values()) < 3:
            for seminar in range(1, 5):
                offered[seminar] = sorted({*offered[seminar], period})
    needed = {1: student_count, 2: student_count / 2, 3: student_count / 2, 4: student_count}
    sessions = []
    for seminar, periods in offered.items():
        share = max(needed[p] / sum(p in other for other in offered.values()) for p in periods)
        capacity = max(2, int(share * spare * generator.uniform(0.8, 1.3)) + 1)
        for period in periods:
            sessions.append(
                SchedulingSession(
                    len(sessions) + 1,
                    seminar,
                    f"Seminar {seminar}",
                    f"Presenter {seminar}",
                    f"Room {seminar}",
                    period,
                    period,
                    capacity,
                )
            )
    popularity = [generator.random() ** 2 + 0.05 for _ in range(seminar_count)]
    students = []
    for number in range(1, student_count + 1):
        pool = list(range(1, seminar_count + 1))
        preferences = []
        for _ in range(min(generator.choice([6, 6, 6, 6, 3, 1]), seminar_count)):
            pick = generator.choices(pool, [popularity[item - 1] for item in pool])[0]
            pool.remove(pick)
            preferences.append(pick)
        students.append(
            SchedulingStudent(
                number,
                f"Student {number}",
                f"s{number}@example.test",
                generator.randint(9, 12),
                datetime(2026, 10, 1, tzinfo=UTC) + timedelta(minutes=number),
                tuple(preferences),
            )
        )
    return SchedulingProblem(1, ((1, 1), (2, 2), (3, 3), (4, 4)), tuple(students), tuple(sessions))


def last_seat_problem() -> SchedulingProblem:
    """One seat, wanted equally by the first student (grade 9) and the last (grade 10)."""
    sessions = [SchedulingSession(1, 1, "Popular", "Presenter 1", "Room 1", 1, 1, 1)]
    for seminar in range(2, 6):
        for period in (1, 2, 3, 4):
            presenter, room = f"Presenter {seminar}", f"Room {seminar}"
            number = len(sessions) + 1
            sessions.append(
                SchedulingSession(
                    number, seminar, f"Open {seminar}", presenter, room, period, period, 6
                )
            )
    wanted = [(9, (1, 2, 3)), *[(9, (2, 3, 4))] * 4, (10, (1, 2, 3))]
    students = tuple(
        SchedulingStudent(
            number,
            f"Student {number}",
            f"s{number}@example.test",
            grade,
            datetime(2026, 10, 1, tzinfo=UTC) + timedelta(minutes=number),
            preferences,
        )
        for number, (grade, preferences) in enumerate(wanted, start=1)
    )
    return SchedulingProblem(1, ((1, 1), (2, 2), (3, 3), (4, 4)), students, tuple(sessions))


def demo_problem() -> SchedulingProblem:
    sessions = []
    seminar_rows = parse_upload("s.csv", (DEMO / "seminars.csv").read_bytes(), "seminar").rows
    for seminar_id, row in enumerate(seminar_rows, start=1):
        data = row.normalized_data
        for period in data["periods"]:
            sessions.append(
                SchedulingSession(
                    len(sessions) + 1,
                    seminar_id,
                    data["title"],
                    data["presenter"],
                    data["room"],
                    period,
                    period,
                    data["capacity"],
                )
            )
    ids = {title: number for number, title in enumerate(TITLES, start=1)}
    content = (DEMO / "form_responses.csv").read_bytes()
    by_email = {
        row.normalized_data["email"]: row.normalized_data
        for row in parse_upload("r.csv", content, "student", TITLES).rows
    }
    ordered = sorted(by_email.values(), key=lambda row: row["submitted_at"])
    students = tuple(
        SchedulingStudent(
            number,
            row["full_name"],
            row["email"],
            row["grade"],
            datetime.fromisoformat(row["submitted_at"]),
            tuple(ids[title] for title in row["preferences"]),
        )
        for number, row in enumerate(ordered, start=1)
    )
    return SchedulingProblem(1, ((1, 1), (2, 2), (3, 3), (4, 4)), students, tuple(sessions))


def score_layers(problem: SchedulingProblem, rules: SchedulingConfiguration, result) -> list[int]:
    """The solver's four goals, in order, for the schedule it chose."""
    seminar_of = {item.id: item.seminar_id for item in problem.sessions}
    received: dict[int, set[int]] = {}
    for item in result.assignments:
        if item.seminar_session_id:
            received.setdefault(item.student_id, set()).add(seminar_of[item.seminar_session_id])
    count = len(problem.students)
    ranked = top_two = points = tie_break = 0
    for order, student in enumerate(problem.students):
        ranks = [
            rank
            for rank, seminar in enumerate(student.preferences, start=1)
            if seminar in received[student.id]
        ]
        ranked += bool(ranks)
        top_two += any(rank <= 2 for rank in ranks)
        grade, time = (student.grade - 8) * count, count - order
        priority = grade + time
        priority += grade * 2 if rules.prioritize_seniors else 0
        priority += time if rules.prioritize_earlier_submissions else 0
        weights = rules.preference_weights
        points += sum(weights[rank - 1] if rank <= len(weights) else 1 for rank in ranks)
        tie_break += priority * len(ranks)
    return [ranked, top_two, points, tie_break]


def convert_problem(problem: SchedulingProblem) -> dict:
    return {
        "students": [
            {"id": item.id, "grade": item.grade, "preferences": list(item.preferences)}
            for item in problem.students
        ],
        "sessions": [
            {
                "seminarId": item.seminar_id,
                "title": item.title,
                "presenter": item.presenter,
                "room": item.room,
                "period": item.block_position,
                "capacity": item.capacity,
            }
            for item in problem.sessions
        ],
    }


def record_schedules() -> list[dict]:
    cases = [
        ("demo", demo_problem(), {}),
        (
            "demo with both priorities",
            demo_problem(),
            {"prioritize_seniors": True, "prioritize_earlier_submissions": True},
        ),
        ("last seat, by grade", last_seat_problem(), {}),
        (
            "last seat, by submission",
            last_seat_problem(),
            {"prioritize_earlier_submissions": True},
        ),
        ("8 students", random_problem(3, 8, 4, 1.3), {}),
        ("41 students, few seats", random_problem(1, 41, 8, 1.1), {}),
        ("120 students, few seats", random_problem(2, 120, 12, 1.05), {"prioritize_seniors": True}),
    ]
    recorded = []
    for name, problem, options in cases:
        rules = SchedulingConfiguration(event_id=1, time_limit_seconds=60, **options)
        result = solve_schedule(problem, rules)
        if result.status != "optimal":
            raise SystemExit(f"'{name}' was not solved to the best answer. Run this again.")
        recorded.append(
            {
                "name": name,
                "problem": convert_problem(problem),
                "prioritizeSeniors": rules.prioritize_seniors,
                "prioritizeEarlierSubmissions": rules.prioritize_earlier_submissions,
                "scores": score_layers(problem, rules, result),
            }
        )
    return recorded


def record_preflight() -> list[dict]:
    demo = demo_problem()
    first, second = demo.sessions[0], demo.sessions[4]
    clash = SchedulingSession(
        99,
        second.seminar_id,
        second.title,
        first.presenter.upper(),
        first.room.lower(),
        first.block_id,
        first.block_position,
        second.capacity,
    )
    cases = {
        "ready": (demo, None),
        "maximum size too small": (demo, 5),
        "no students": (SchedulingProblem(1, demo.blocks, (), demo.sessions), None),
        "no sessions": (SchedulingProblem(1, demo.blocks, demo.students, ()), None),
        "two seminars": (
            SchedulingProblem(1, demo.blocks, demo.students[:3], demo.sessions[:8]),
            None,
        ),
        "same room and presenter": (
            SchedulingProblem(1, demo.blocks, demo.students, (*demo.sessions, clash)),
            None,
        ),
        "short lists": (random_problem(1, 41, 8, 1.1), None),
    }
    recorded = []
    for name, (problem, maximum) in cases.items():
        rules = SchedulingConfiguration(event_id=1, maximum_seminar_size=maximum)
        result = preflight_schedule(problem, rules)
        recorded.append(
            {
                "name": name,
                "problem": convert_problem(problem),
                "maximumSeminarSize": maximum,
                "errors": result.errors,
                "warnings": result.warnings,
            }
        )
    return recorded


def main() -> None:
    expected = {
        "titles": TITLES,
        "imports": record_imports(),
        "text": record_text(),
        "matches": record_matches(),
        "headers": [[header, preference_rank(header) or None] for header in HEADERS],
        "times": [[text, attempt_time(text)] for text in TIMES],
        "grades": [[text, _parse_grade(text)] for text in GRADES],
        "periods": [[text, _parse_periods(text)] for text in PERIODS],
        "rules": [[text, *parse_scheduling_rule(text)] for text in RULES],
        "pdfText": [[text, pdf_text(text)] for text in PDF_TEXTS],
        "filenames": [[text, safe_filename(text)] for text in FILENAMES],
        "preflight": record_preflight(),
        "schedules": record_schedules(),
    }
    OUTPUT.write_text(
        json.dumps(expected, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(f"Wrote {OUTPUT.relative_to(PROJECT_ROOT)}")


if __name__ == "__main__":
    main()
