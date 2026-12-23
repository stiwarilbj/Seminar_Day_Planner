from __future__ import annotations

import io
import json
import sqlite3
import zipfile

import pandas as pd
import pytest

from seminar_day_planner.ingestion.parsers import (
    parse_delimited_bytes,
    parse_json_bytes,
    parse_natural_language,
    parse_scheduling_rule,
    parse_upload,
    preference_rank,
)

KNOWN = ["Robotics Lab", "Film Scoring", "Climate Science", "Creative Coding"]


def test_legacy_google_forms_column_order_is_read_correctly() -> None:
    content = (
        b"Timestamp,Name,Grade,Email,Pref 1,Pref 2,Pref 3\n"
        b"2026-08-01T08:00:00Z,Maya Anderson,12,maya@example.test,"
        b"Robotics Lab,Film Scoring,Climate Science\n"
    )
    preview = parse_delimited_bytes(content, "student", KNOWN)
    assert preview.error_count == 0
    row = preview.rows[0].normalized_data
    assert row["email"] == "maya@example.test"
    assert row["grade"] == 12
    assert row["preferences"] == KNOWN[:3]
    assert preview.field_mappings["Name"] == "full_name"
    assert preview.field_mappings["Pref 1"] == "preference 1"


def test_natural_language_student_parser_is_local_and_predictable() -> None:
    preview = parse_natural_language(
        "Maya Anderson, grade 12, maya@example.test, wants Robotics Lab, "
        "then Film Scoring, then Climate Science",
        "student",
        KNOWN,
    )
    assert preview.error_count == 0
    assert preview.rows[0].normalized_data["preferences"] == KNOWN[:3]


def test_missing_email_is_a_review_error() -> None:
    preview = parse_natural_language(
        "Maya Anderson, grade 12, wants Robotics Lab, then Film Scoring",
        "student",
        KNOWN,
    )
    assert preview.error_count == 1
    assert any("email" in message for message in preview.rows[0].messages)


def test_close_seminar_name_is_mapped_with_warning() -> None:
    preview = parse_natural_language(
        "Maya Anderson, grade 12, maya@example.test, wants Coding Lab, then Film Scoring",
        "student",
        KNOWN,
    )
    assert preview.warning_count == 1
    assert preview.rows[0].normalized_data["preferences"][0] == "Creative Coding"


def test_json_accepts_wrapped_student_records() -> None:
    payload = {
        "students": [
            {
                "Name": "Maya Anderson",
                "Email": "maya@example.test",
                "Grade": 12,
                "preferences": ["Robotics Lab", "Film Scoring"],
            }
        ]
    }
    preview = parse_json_bytes(json.dumps(payload).encode(), "student", KNOWN)
    assert preview.ready_count == 1


def test_unknown_rule_changes_nothing() -> None:
    settings, warnings = parse_scheduling_rule("make it awesome")
    assert settings == {}
    assert warnings


def test_known_rule_with_unknown_language_is_not_silently_applied() -> None:
    settings, warnings = parse_scheduling_rule("balance lunch and skip breakfast")
    assert settings["balance_lunch"] is True
    assert "skip breakfast" in warnings[0]


def test_supported_rules_are_detected() -> None:
    settings, warnings = parse_scheduling_rule(
        "Try to give seniors their first choice and keep lunch groups balanced."
    )
    assert settings["prioritize_seniors"] is True
    assert settings["balance_lunch"] is True
    assert warnings == []


GOOGLE_FORMS_CSV = (
    b'"Timestamp","Email Address","Full name","Grade","1st choice","2nd choice","3rd choice"\n'
    b'"2026/10/05 8:00:12 AM EDT","maya@example.test","Maya Anderson","12",'
    b'"Robotics Lab","Film Scoring","Climate Science"\n'
)


def test_real_google_forms_download_is_read_without_edits() -> None:
    preview = parse_upload("Seminar Day.csv", GOOGLE_FORMS_CSV, "student", KNOWN)
    assert (preview.error_count, preview.warning_count) == (0, 0)
    row = preview.rows[0].normalized_data
    assert row["preferences"] == KNOWN[:3]
    assert row["submitted_at"] == "2026-10-05T12:00:12Z"
    assert "ignored" not in preview.field_mappings.values()


def test_google_forms_zip_is_read_directly() -> None:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("Seminar Day.csv", GOOGLE_FORMS_CSV)
    preview = parse_upload("Seminar Day.csv.zip", buffer.getvalue(), "student", KNOWN)
    assert preview.ready_count == 1

    with zipfile.ZipFile(buffer, "a") as archive:
        archive.writestr("other.csv", "a,b")
    with pytest.raises(ValueError, match="exactly one CSV"):
        parse_upload("two.zip", buffer.getvalue(), "student", KNOWN)
    with pytest.raises(ValueError, match="could not be opened"):
        parse_upload("broken.zip", b"not a zip", "student", KNOWN)


@pytest.mark.parametrize(
    ("header", "rank"),
    [
        ("Pref 1", 1),
        ("Preference_2", 2),
        ("Choice #3", 3),
        ("2nd choice", 2),
        ("What is your third seminar choice?", 3),
        ("Rank your seminars [4th choice]", 4),
        ("Grade", None),
        ("Pick your top 3 choices", None),
    ],
)
def test_choice_headers(header: str, rank: int | None) -> None:
    assert preference_rank(header) == rank


def test_question_style_headers_and_written_grades() -> None:
    content = (
        b"Timestamp,Parent email,School email address,What is your full name?,"
        b"What grade are you in?,Choice 1\n"
        b"10/5/2026 8:00:12,parent@example.test,maya@example.test,Maya Anderson,12th grade,"
        b"Robotics Lab\n"
    )
    row = parse_delimited_bytes(content, "student", KNOWN).rows[0]
    assert row.status == "valid"
    assert row.normalized_data["email"] == "maya@example.test"
    assert row.normalized_data["grade"] == 12


def test_blank_choices_and_numeric_ids_are_accepted() -> None:
    content = (
        b"First name,Last name,Email,Grade,Student ID,Choice 1,Choice 2\n"
        b"Maya,Anderson,maya@example.test,12,10234,Robotics Lab,\n"
        b",,,,,,\n"
    )
    preview = parse_delimited_bytes(content, "student", KNOWN)
    assert [row.status for row in preview.rows] == ["valid"]
    row = preview.rows[0].normalized_data
    assert row["full_name"] == "Maya Anderson"
    assert row["external_id"] == "10234"
    assert row["preferences"] == ["Robotics Lab"]


def test_common_form_mistakes_become_warnings() -> None:
    content = (
        b"Timestamp,Name,Email,Grade,Choice 1,Choice 2\n"
        b"yesterday,Maya A,maya@example.test,12,Robotics Lab,Film Scoring\n"
        b",Liam B,liam@example.test,11,Robotics Lab,Robotics Lab\n"
        b",Liam B,LIAM@example.test,11,Film Scoring,Robotics Lab\n"
    )
    preview = parse_delimited_bytes(content, "student", KNOWN)
    assert preview.error_count == 0
    messages = [" ".join(row.messages) for row in preview.rows]
    assert "Could not read the time" in messages[0]
    assert "chosen twice" in messages[1] and "Row 4 will be used" in messages[1]
    assert messages[2] == ""
    assert [row.row_number for row in preview.rows] == [2, 3, 4]


def test_seminar_file_with_numeric_rooms_blank_descriptions_and_ranges() -> None:
    content = (
        b"Title,Presenter,Room,Capacity,Periods,Description\n"
        b'Robotics Lab,Mr. Harris,201,18,"1,2,3,4",\n'
        b"Film Scoring,Mr. Chen,202,18,2-4,\n"
        b"Mock Trial,Ms. Lewis,203,18,all,\n"
        b"Late Show,Ms. Late,204,18,5,\n"
    )
    preview = parse_delimited_bytes(content, "seminar")
    assert [row.status for row in preview.rows] == ["valid", "valid", "valid", "error"]
    assert preview.rows[0].normalized_data["room"] == "201"
    assert preview.rows[1].normalized_data["periods"] == [2, 3, 4]
    assert preview.rows[2].normalized_data["periods"] == [1, 2, 3, 4]
    assert "between 1 and 4" in preview.rows[3].messages[0]


def test_unquoted_periods_explain_the_fix() -> None:
    content = b"Title,Presenter,Room,Capacity,Periods\nRobotics Lab,Mr. Harris,201,18,1,2,3,4\n"
    with pytest.raises(ValueError, match="Line 2 has more values.*quotes"):
        parse_delimited_bytes(content, "seminar")


def test_excel_encodings_and_workbooks() -> None:
    header = "Title,Presenter,Room,Capacity,Periods\n"
    text = header + 'Women’s History,Ms. Lee,201,18,"1,2"\n'
    for encoding in ("cp1252", "utf-8", "utf-8-sig"):
        preview = parse_delimited_bytes(text.encode(encoding), "seminar")
        assert preview.rows[0].normalized_data["title"] == "Women’s History"

    workbook = io.BytesIO()
    pd.DataFrame(
        {
            "Timestamp": [pd.Timestamp("2026-10-05 08:00")] * 2,
            "Name": ["Maya A", "Liam B"],
            "Email": ["maya@example.test", "liam@example.test"],
            "Grade": [12, 11],
            "Student ID": [10234, None],
            "1st choice": ["Robotics Lab", "Film Scoring"],
            "2nd choice": [None, None],
        }
    ).to_excel(workbook, index=False)
    preview = parse_upload("responses.xlsx", workbook.getvalue(), "student", KNOWN)
    assert [row.messages for row in preview.rows] == [[], []]
    assert preview.rows[0].normalized_data["submitted_at"] == "2026-10-05T08:00:00Z"
    assert preview.rows[0].normalized_data["external_id"] == "10234"
    assert preview.rows[1].normalized_data["external_id"] is None


def test_sqlite_prefers_the_matching_table(tmp_path) -> None:
    path = tmp_path / "school.db"
    with sqlite3.connect(path) as connection:
        connection.execute("CREATE TABLE seminars (title, presenter, room, capacity, periods)")
        connection.execute("INSERT INTO seminars VALUES ('Robotics Lab', 'Mr. H', 201, 18, '1,2')")
        connection.execute("CREATE TABLE students (name, email, grade, choice_1)")
        connection.execute("INSERT INTO students VALUES ('Maya', 'm@example.test', 12, 'Robotics Lab')")
    connection.close()
    content = path.read_bytes()
    assert parse_upload("school.db", content, "student", KNOWN).error_count == 0
    assert parse_upload("school.db", content, "seminar").error_count == 0


def test_empty_and_unsupported_files_are_explained() -> None:
    with pytest.raises(ValueError, match="No student rows"):
        parse_upload("empty.csv", b"Name,Email\n", "student", KNOWN)
    with pytest.raises(ValueError, match="Use a CSV"):
        parse_upload("notes.pdf", b"", "student", KNOWN)


def test_file_uploaded_under_the_wrong_type_is_explained() -> None:
    seminars = b'Title,Presenter,Room,Capacity,Periods\nRobotics Lab,Mr. H,201,18,"1,2"\n'
    with pytest.raises(ValueError, match="looks like a seminars file"):
        parse_upload("seminars.csv", seminars, "student", KNOWN)
    with pytest.raises(ValueError, match="looks like a students file"):
        parse_upload("responses.csv", GOOGLE_FORMS_CSV, "seminar")
