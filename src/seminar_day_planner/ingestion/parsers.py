from __future__ import annotations

import csv
import io
import json
import re
import sqlite3
import tempfile
import zipfile
from contextlib import closing
from difflib import SequenceMatcher, get_close_matches
from pathlib import Path
from typing import Any, Literal

import pandas as pd
from pydantic import ValidationError

from seminar_day_planner.types import (
    TOTAL_PERIODS,
    ImportPreview,
    ImportRowPreview,
    SeminarImportRow,
    StudentImportRow,
)

TargetType = Literal["student", "seminar"]

HEADER_ALIASES = {
    "fullname": "full_name",
    "firstname": "first_name",
    "lastname": "last_name",
    "studentname": "full_name",
    "name": "full_name",
    "emailaddress": "email",
    "schoolemail": "email",
    "email": "email",
    "gradelevel": "grade",
    "grade": "grade",
    "timestamp": "submitted_at",
    "submittedat": "submitted_at",
    "submissiontime": "submitted_at",
    "studentid": "external_id",
    "externalid": "external_id",
    "classname": "title",
    "seminarname": "title",
    "seminar": "title",
    "title": "title",
    "teacher": "presenter",
    "speaker": "presenter",
    "presenter": "presenter",
    "roomnumber": "room",
    "location": "room",
    "room": "room",
    "cap": "capacity",
    "maxstudents": "capacity",
    "classsize": "capacity",
    "capacity": "capacity",
    "availableperiods": "periods",
    "offeredperiods": "periods",
    "periods": "periods",
    "description": "description",
}


ORDINALS = {
    word: rank
    for rank, word in enumerate(
        ("first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"), start=1
    )
}
CHOICE_WORD = r"(?:pref(?:erence)?|choice|pick)"
CHOICE_HEADERS = (
    re.compile(rf"\b{CHOICE_WORD}\s*(\d{{1,2}})\b"),  # Choice 1, Pref_1, Choice #1
    re.compile(rf"\b(\d{{1,2}})(?:st|nd|rd|th)\s+(?:\w+\s+)?{CHOICE_WORD}\b"),  # 1st choice
    re.compile(rf"\b({'|'.join(ORDINALS)})\s+(?:\w+\s+)?{CHOICE_WORD}\b"),  # First choice
)
# A question such as "Parent email" must not be mistaken for the student's own details.
OTHER_PEOPLE = {"parent", "guardian", "teacher", "homeroom", "emergency", "seminar", "advisor"}
TEXT_FIELDS = {"full_name", "first_name", "last_name", "email", "external_id"}
TEXT_FIELDS |= {"title", "presenter", "room", "description"}
SEMINAR_FIELDS = {"title", "presenter", "room", "capacity", "periods", "description"}
GRADE_WORDS = {"freshman": 9, "sophomore": 10, "junior": 11, "senior": 12}
TIMEZONE_HOURS = {"EST": -5, "EDT": -4, "CST": -6, "CDT": -5, "MST": -7, "MDT": -6}
TIMEZONE_HOURS |= {"PST": -8, "PDT": -7, "GMT": 0, "UTC": 0}
TIMEZONE_SUFFIX = re.compile(
    rf"\s+(?P<zone>{'|'.join(TIMEZONE_HOURS)})(?P<hours>[+-]\d{{1,2}})?(?::?(?P<minutes>\d{{2}}))?$",
    flags=re.IGNORECASE,
)
MAX_UNZIPPED_BYTES = 10_000_000


def canonical_header(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(value).strip().casefold())


def preference_rank(header: str) -> int | None:
    """Return 2 for headers such as 'Choice 2', '2nd choice', or 'Second choice'."""
    words = re.sub(r"[^a-z0-9]+", " ", str(header).casefold()).strip()
    for pattern in CHOICE_HEADERS:
        if match := pattern.search(words):
            value = match.group(1)
            return ORDINALS.get(value) or int(value)
    return None


def map_columns(headers: list[str], target_type: TargetType) -> dict[str, str]:
    """Match each column header to a planner field. Unmatched headers are left out."""
    mapping: dict[str, str] = {}
    for header in headers:
        key = canonical_header(header)
        if target_type == "student" and (rank := preference_rank(header)):
            mapping[header] = f"preference {rank}"
        elif target_type == "student" and key == "preferences":
            mapping[header] = "preferences"
        elif target_type == "seminar" and key == "name":
            mapping[header] = "title"
        elif field := HEADER_ALIASES.get(key):
            if (field in SEMINAR_FIELDS) == (target_type == "seminar"):
                mapping[header] = field

    if target_type == "student":
        # Forms often use whole questions as headers, such as "What grade are you in?"
        for word, field in (("email", "email"), ("grade", "grade"), ("name", "full_name")):
            if field in mapping.values() or (word == "name" and "last_name" in mapping.values()):
                continue
            for header in headers:
                words = set(re.findall(r"[a-z0-9]+", str(header).casefold()))
                if header not in mapping and word in words and not words & OTHER_PEOPLE:
                    mapping[header] = field
                    break
    return mapping


def _is_blank(value: Any) -> bool:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return True
    return str(value).strip() == ""


def _text(value: Any) -> str:
    """Keep IDs and room numbers as text, without the '.0' spreadsheets can add."""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()


def _apply_columns(raw: dict[str, Any], columns: dict[str, str]) -> dict[str, Any]:
    mapped: dict[str, Any] = {}
    for header, field in columns.items():
        value = raw.get(header)
        if _is_blank(value) or field in mapped:
            continue
        mapped[field] = _text(value) if field in TEXT_FIELDS else value
    return mapped


def _validation_messages(error: ValidationError) -> list[str]:
    return [
        f"{'.'.join(str(part) for part in item['loc'])}: {item['msg']}"
        for item in error.errors()
    ]


def _parse_datetime(value: Any) -> str:
    """Read a timestamp, including the 'AM EST' and 'AM GMT-5' endings Google Forms writes."""
    text = str(value).strip()
    if match := TIMEZONE_SUFFIX.search(text):
        hours = int(match["hours"] or TIMEZONE_HOURS[match["zone"].upper()])
        sign = "-" if hours < 0 else "+"
        text = f"{text[: match.start()]} {sign}{abs(hours):02d}:{match['minutes'] or '00'}"
    return pd.to_datetime(text, utc=True, errors="raise").to_pydatetime().isoformat()


def _parse_grade(value: Any) -> Any:
    """Read 12, '12th grade', 'Grade 12', or 'Senior'. Anything else is left for review."""
    text = str(value).casefold()
    if match := re.search(r"\b(9|10|11|12)(?:\.0+)?(?:th)?\b", text):
        return int(match.group(1))
    return next((grade for word, grade in GRADE_WORDS.items() if word in text), value)


def _parse_periods(value: Any) -> list[int]:
    if isinstance(value, list):
        return [int(item) for item in value]
    text = str(value).casefold()
    if text.strip() == "all":
        return list(range(1, TOTAL_PERIODS + 1))
    text = re.sub(
        r"\b(\d)\s*(?:-|–|to|through)\s*(\d)\b",
        lambda match: ",".join(str(n) for n in range(int(match[1]), int(match[2]) + 1)),
        text,
    )
    return [int(item) for item in re.findall(r"\d+", text)]


def _closest_seminar(choice: str, known_seminars: list[str]) -> str | None:
    direct_matches = get_close_matches(choice, known_seminars, n=1, cutoff=0.62)
    if direct_matches:
        return direct_matches[0]
    ignored_words = {"a", "and", "in", "intro", "lab", "of", "the", "to"}
    choice_tokens = set(re.findall(r"[a-z0-9]+", choice.casefold())) - ignored_words
    scored: list[tuple[float, str]] = []
    for candidate in known_seminars:
        candidate_tokens = set(re.findall(r"[a-z0-9]+", candidate.casefold())) - ignored_words
        shared = choice_tokens & candidate_tokens
        union = choice_tokens | candidate_tokens
        token_score = len(shared) / len(union) if union else 0
        sequence_score = SequenceMatcher(None, choice.casefold(), candidate.casefold()).ratio()
        scored.append((token_score * 0.75 + sequence_score * 0.25, candidate))
    best_score, best_candidate = max(scored, default=(0, ""))
    return best_candidate if best_score >= 0.38 else None


def _student_from_mapping(
    raw: dict[str, Any],
    row_number: int,
    known_seminars: list[str] | None,
) -> ImportRowPreview:
    mapped = _apply_columns(raw, map_columns(list(raw), "student"))
    messages: list[str] = []
    status: Literal["valid", "warning", "error"] = "valid"

    first_name, last_name = mapped.pop("first_name", ""), mapped.pop("last_name", "")
    if "full_name" not in mapped and (first_name or last_name):
        mapped["full_name"] = f"{first_name} {last_name}".strip()

    ranked = {
        int(field.split()[1]): mapped.pop(field)
        for field in list(mapped)
        if field.startswith("preference ")
    }
    listed = mapped.pop("preferences", None)
    if isinstance(listed, str):
        listed = listed.split(",")
    choices = listed if isinstance(listed, list) else [ranked[rank] for rank in sorted(ranked)]
    choices = [str(choice).strip() for choice in choices if not _is_blank(choice)]

    if "grade" in mapped:
        mapped["grade"] = _parse_grade(mapped["grade"])
    if "submitted_at" in mapped:
        try:
            mapped["submitted_at"] = _parse_datetime(mapped["submitted_at"])
        except (ValueError, OverflowError):
            status = "warning"
            messages.append(f"Could not read the time '{mapped['submitted_at']}'. Using now.")
            del mapped["submitted_at"]

    canonical = {item.casefold(): item for item in known_seminars or []}
    preferences: list[str] = []
    for choice in choices:
        name = canonical.get(choice.casefold(), choice)
        if canonical and choice.casefold() not in canonical:
            if match := _closest_seminar(choice, known_seminars or []):
                name = match
                status = "warning" if status == "valid" else status
                messages.append(f"Mapped unknown seminar '{choice}' to '{match}'.")
            else:
                status = "error"
                messages.append(f"Unknown seminar: {choice}")
        if name.casefold() in {item.casefold() for item in preferences}:
            status = "warning" if status == "valid" else status
            messages.append(f"'{name}' was chosen twice. Kept the higher rank.")
            continue
        preferences.append(name)
    mapped["preferences"] = preferences

    try:
        mapped = StudentImportRow.model_validate(mapped).model_dump(mode="json")
    except ValidationError as error:
        status = "error"
        messages.extend(_validation_messages(error))
    return ImportRowPreview(
        row_number=row_number,
        target_type="student",
        normalized_data=mapped,
        status=status,
        messages=messages,
    )


def _seminar_from_mapping(raw: dict[str, Any], row_number: int) -> ImportRowPreview:
    mapped = _apply_columns(raw, map_columns(list(raw), "seminar"))
    messages: list[str] = []
    status: Literal["valid", "error"] = "valid"
    try:
        if "periods" in mapped:
            mapped["periods"] = _parse_periods(mapped["periods"])
        if "capacity" in mapped:
            mapped["capacity"] = int(float(mapped["capacity"]))
    except (TypeError, ValueError):
        pass  # Validation below reports the bad value on this row.
    try:
        mapped = SeminarImportRow.model_validate(mapped).model_dump(mode="json")
    except ValidationError as error:
        status = "error"
        messages.extend(_validation_messages(error))
    return ImportRowPreview(
        row_number=row_number,
        target_type="seminar",
        normalized_data=mapped,
        status=status,
        messages=messages,
    )


def _flag_repeat_responses(rows: list[ImportRowPreview]) -> None:
    """Students can submit a form twice. The last row is saved last, so it wins."""
    last_row: dict[str, int] = {}
    for row in rows:
        if email := row.normalized_data.get("email"):
            last_row[str(email).casefold()] = row.row_number
    for row in rows:
        winner = last_row.get(str(row.normalized_data.get("email", "")).casefold())
        if winner is not None and winner != row.row_number:
            row.status = "warning" if row.status == "valid" else row.status
            row.messages.append(f"Same email as row {winner}. Row {winner} will be used.")


def _records_to_preview(
    records: list[dict[str, Any]],
    source_type: str,
    target_type: TargetType,
    known_seminars: list[str] | None = None,
    first_row: int = 1,
) -> ImportPreview:
    headers = list(records[0]) if records else []
    columns = map_columns(headers, target_type)
    other_type: TargetType = "seminar" if target_type == "student" else "student"
    if len(map_columns(headers, other_type)) > len(columns):
        raise ValueError(
            f"This looks like a {other_type}s file. "
            f"Switch to {other_type.title()}s at the top, then upload it again."
        )

    rows: list[ImportRowPreview] = []
    for row_number, record in enumerate(records, start=first_row):
        if all(_is_blank(value) for value in record.values()):
            continue
        if target_type == "student":
            rows.append(_student_from_mapping(record, row_number, known_seminars))
        else:
            rows.append(_seminar_from_mapping(record, row_number))
    if not rows:
        raise ValueError(f"No {target_type} rows were found in this file.")
    if target_type == "student":
        _flag_repeat_responses(rows)
    return ImportPreview(
        source_type=source_type,
        target_type=target_type,
        rows=rows,
        field_mappings={str(header): columns.get(header, "ignored") for header in headers},
    )


def _decode(content: bytes) -> str:
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return content.decode("cp1252", errors="replace")  # Excel's plain "CSV" format


def parse_delimited_bytes(
    content: bytes,
    target_type: TargetType,
    known_seminars: list[str] | None = None,
) -> ImportPreview:
    text = _decode(content)
    header_line = text.lstrip().split("\n", 1)[0]
    delimiter = max(",\t;", key=header_line.count)
    reader = csv.DictReader(io.StringIO(text, newline=""), delimiter=delimiter, restval="")
    records = []
    for record in reader:
        if any(not _is_blank(value) for value in record.pop(None, [])):
            raise ValueError(
                f"Line {reader.line_num} has more values than the header row. "
                'Put quotes around any value that contains a comma, such as "1,2,3,4".'
            )
        records.append(record)
    return _records_to_preview(records, "csv", target_type, known_seminars, first_row=2)


def parse_zip_bytes(
    content: bytes,
    target_type: TargetType,
    known_seminars: list[str] | None = None,
) -> ImportPreview:
    """Read the .csv.zip that Google Forms downloads."""
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            files = [
                item
                for item in archive.infolist()
                if item.filename.casefold().endswith(".csv")
                and not item.filename.startswith("__MACOSX/")
            ]
            if len(files) != 1:
                raise ValueError(f"The ZIP must contain exactly one CSV file. Found {len(files)}.")
            if files[0].file_size > MAX_UNZIPPED_BYTES:
                raise ValueError("The CSV inside this ZIP is larger than 10 MB.")
            csv_content = archive.read(files[0])
    except zipfile.BadZipFile as error:
        raise ValueError("This ZIP file could not be opened.") from error
    return parse_delimited_bytes(csv_content, target_type, known_seminars)


def parse_spreadsheet_bytes(
    content: bytes,
    target_type: TargetType,
    known_seminars: list[str] | None = None,
) -> ImportPreview:
    dataframe = pd.read_excel(io.BytesIO(content), dtype=str, keep_default_na=False)
    records = dataframe.to_dict(orient="records")
    return _records_to_preview(records, "excel", target_type, known_seminars, first_row=2)


def parse_json_bytes(
    content: bytes,
    target_type: TargetType,
    known_seminars: list[str] | None = None,
) -> ImportPreview:
    parsed = json.loads(content.decode("utf-8-sig"))
    if isinstance(parsed, dict):
        plural_key = "students" if target_type == "student" else "seminars"
        parsed = parsed.get(plural_key, parsed.get("rows", []))
    if not isinstance(parsed, list) or not all(isinstance(item, dict) for item in parsed):
        raise ValueError("JSON must contain a list of student or seminar objects.")
    return _records_to_preview(parsed, "json", target_type, known_seminars)


def parse_sqlite_table(
    database_path: Path,
    target_type: TargetType,
    table_name: str | None = None,
    known_seminars: list[str] | None = None,
) -> ImportPreview:
    uri = f"file:{database_path.resolve()}?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as connection:
        tables = [
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master "
                "WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
            )
        ]
        if not tables:
            raise ValueError("The SQLite file has no readable tables.")
        expected = f"{target_type}s"
        matching = [name for name in tables if name.casefold() == expected]
        selected = table_name or (matching or tables)[0]
        if selected not in tables:
            raise ValueError(f"Unknown SQLite table: {selected}")
        quoted = selected.replace('"', '""')
        cursor = connection.execute(f'SELECT * FROM "{quoted}"')
        columns = [item[0] for item in cursor.description]
        records = [dict(zip(columns, row, strict=True)) for row in cursor.fetchall()]
    return _records_to_preview(records, "sqlite", target_type, known_seminars)


def parse_upload(
    filename: str,
    content: bytes,
    target_type: TargetType,
    known_seminars: list[str] | None = None,
) -> ImportPreview:
    """Choose a parser from the file extension."""
    suffix = Path(filename).suffix.casefold()
    known = known_seminars if target_type == "student" else None
    if suffix in {".csv", ".tsv", ".txt"}:
        return parse_delimited_bytes(content, target_type, known)
    if suffix == ".zip":
        return parse_zip_bytes(content, target_type, known)
    if suffix in {".xlsx", ".xlsm"}:
        return parse_spreadsheet_bytes(content, target_type, known)
    if suffix == ".json":
        return parse_json_bytes(content, target_type, known)
    if suffix in {".db", ".sqlite", ".sqlite3"}:
        # SQLite needs a real file. The folder is deleted as soon as the rows are read.
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "upload.db"
            path.write_bytes(content)
            return parse_sqlite_table(path, target_type, known_seminars=known)
    raise ValueError("Use a CSV, ZIP, Excel, JSON, or SQLite file.")


STUDENT_LINE = re.compile(
    r"^(?P<name>[^,]+),\s*grade\s+(?P<grade>9|10|11|12)"
    r"(?:,\s*(?P<email>[^,\s]+@[^,\s]+))?"
    r"\s*,?\s*(?:wants|prefers)\s+(?P<preferences>.+)$",
    flags=re.IGNORECASE,
)

SEMINAR_LINE = re.compile(
    r"^(?P<title>.+?)\s+with\s+(?P<presenter>.+?)\s+in\s+(?P<room>.+?),\s*"
    r"capacity\s+(?P<capacity>\d+),\s*periods?\s+(?P<periods>.+)$",
    flags=re.IGNORECASE,
)


def parse_natural_language(
    text: str,
    target_type: TargetType,
    known_seminars: list[str] | None = None,
) -> ImportPreview:
    rows: list[ImportRowPreview] = []
    for row_number, line in enumerate(text.splitlines(), start=1):
        line = line.strip()
        if not line:
            continue
        pattern = STUDENT_LINE if target_type == "student" else SEMINAR_LINE
        match = pattern.match(line)
        if not match:
            rows.append(
                ImportRowPreview(
                    row_number=row_number,
                    target_type=target_type,
                    normalized_data={"source_text": line},
                    status="error",
                    messages=["Could not understand this line. Check the import guide format."],
                )
            )
            continue
        values = match.groupdict()
        if target_type == "student":
            preferences = re.split(r"\s*(?:>|,|\bthen\b)\s*", values["preferences"])
            raw = {
                "Name": values["name"],
                "Grade": values["grade"],
                "Email": values.get("email") or "",
                "preferences": [item for item in preferences if item],
            }
            rows.append(_student_from_mapping(raw, row_number, known_seminars))
        else:
            raw = {
                "Title": values["title"],
                "Presenter": values["presenter"],
                "Room": values["room"],
                "Capacity": values["capacity"],
                "Periods": values["periods"],
            }
            rows.append(_seminar_from_mapping(raw, row_number))
    field_mappings = (
        {
            "name phrase": "full_name",
            "grade phrase": "grade",
            "email phrase": "email",
            "wants phrase": "preferences",
        }
        if target_type == "student"
        else {
            "title phrase": "title",
            "with phrase": "presenter",
            "in phrase": "room",
            "capacity phrase": "capacity",
            "periods phrase": "periods",
        }
    )
    return ImportPreview(
        source_type="natural_language",
        target_type=target_type,
        rows=rows,
        field_mappings=field_mappings,
    )


def parse_scheduling_rule(text: str) -> tuple[dict[str, bool], list[str]]:
    normalized = " ".join(text.casefold().split())
    settings: dict[str, bool] = {}
    recognized: list[str] = []
    remainder = normalized
    patterns = (
        (("balance lunch", "keep lunch groups balanced"), "balance_lunch"),
        (("prioritize seniors", "give seniors", "seniors first"), "prioritize_seniors"),
        (("earlier submissions", "first submitted", "submitted first"), "prioritize_earlier_submissions"),
        (("maximize first choices", "first choice"), "maximize_preferences"),
    )
    for phrases, setting in patterns:
        matched_phrases = [phrase for phrase in phrases if phrase in normalized]
        if matched_phrases:
            settings[setting] = True
            recognized.append(setting.replace("_", " "))
            for phrase in sorted(matched_phrases, key=len, reverse=True):
                remainder = remainder.replace(phrase, " ")

    remainder_words = re.findall(r"[a-z0-9]+", remainder)
    filler_words = {"and", "please", "the", "their", "to", "try"}
    unsupported_words = [word for word in remainder_words if word not in filler_words]
    if unsupported_words:
        unsupported = " ".join(unsupported_words)
        warnings = [f"Unsupported rule language: '{unsupported}'."]
    elif normalized and not recognized:
        warnings = ["No supported rule was found. Nothing was changed."]
    else:
        warnings = []
    return settings, warnings
