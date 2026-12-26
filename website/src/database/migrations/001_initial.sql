-- Every table is in 1NF, 2NF, 3NF, BCNF, 4NF, and 5NF. docs/website-database.md explains why,
-- and tests/unit/normal-forms.test.ts proves it against this file.
--
-- Two house rules keep it that way:
--   1. No column is ever NULL. An optional fact gets its own table (see run_size_limits).
--   2. Nothing is stored that a query can work out, such as counts and percentages.

-- One row: the details printed on the form and the PDFs. Empty text means "not set".
CREATE TABLE planner (
    planner_id      INTEGER NOT NULL PRIMARY KEY CHECK (planner_id = 1),
    school_name     TEXT    NOT NULL CHECK (length(school_name) BETWEEN 1 AND 160),
    event_name      TEXT    NOT NULL CHECK (length(event_name) BETWEEN 1 AND 120),
    email_domain    TEXT    NOT NULL DEFAULT '' CHECK (length(email_domain) <= 253),
    responses_close TEXT    NOT NULL DEFAULT '' CHECK (length(responses_close) <= 120)
) STRICT;

CREATE TABLE periods (
    period INTEGER NOT NULL PRIMARY KEY CHECK (period > 0)
) STRICT;

CREATE TABLE lunch_periods (
    period INTEGER NOT NULL PRIMARY KEY REFERENCES periods (period)
) STRICT;

CREATE TABLE seminars (
    seminar_id  INTEGER NOT NULL PRIMARY KEY,
    title       TEXT    NOT NULL COLLATE NOCASE UNIQUE CHECK (length(title) BETWEEN 2 AND 160),
    presenter   TEXT    NOT NULL CHECK (length(presenter) BETWEEN 2 AND 120),
    room        TEXT    NOT NULL CHECK (length(room) BETWEEN 1 AND 80),
    capacity    INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 500),
    description TEXT    NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
    is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
) STRICT;

-- The periods each seminar is offered in.
CREATE TABLE sessions (
    seminar_id INTEGER NOT NULL REFERENCES seminars (seminar_id) ON DELETE CASCADE,
    period     INTEGER NOT NULL REFERENCES periods (period),
    PRIMARY KEY (seminar_id, period)
) STRICT, WITHOUT ROWID;

-- Only what scheduling and the printed lists need.
CREATE TABLE students (
    student_id   INTEGER NOT NULL PRIMARY KEY,
    email        TEXT    NOT NULL COLLATE NOCASE UNIQUE CHECK (length(email) BETWEEN 5 AND 254),
    full_name    TEXT    NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
    grade        INTEGER NOT NULL CHECK (grade BETWEEN 9 AND 12),
    submitted_at TEXT    NOT NULL
) STRICT;

CREATE TABLE preferences (
    student_id INTEGER NOT NULL REFERENCES students (student_id) ON DELETE CASCADE,
    rank       INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 12),
    seminar_id INTEGER NOT NULL REFERENCES seminars (seminar_id) ON DELETE CASCADE,
    PRIMARY KEY (student_id, rank),
    UNIQUE (student_id, seminar_id)
) STRICT, WITHOUT ROWID;

-- AUTOINCREMENT, so two different exports can never carry the same run number.
CREATE TABLE schedule_runs (
    run_id                        INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    created_at                    TEXT    NOT NULL,
    is_optimal                    INTEGER NOT NULL CHECK (is_optimal IN (0, 1)),
    prioritizes_seniors           INTEGER NOT NULL CHECK (prioritizes_seniors IN (0, 1)),
    prioritizes_early_submissions INTEGER NOT NULL CHECK (prioritizes_early_submissions IN (0, 1))
) STRICT;

-- A row exists only when staff set a maximum seminar size for the run.
CREATE TABLE run_size_limits (
    run_id       INTEGER NOT NULL PRIMARY KEY REFERENCES schedule_runs (run_id) ON DELETE CASCADE,
    maximum_size INTEGER NOT NULL CHECK (maximum_size BETWEEN 1 AND 500)
) STRICT;

CREATE TABLE lunch_assignments (
    run_id     INTEGER NOT NULL REFERENCES schedule_runs (run_id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES students (student_id) ON DELETE CASCADE,
    period     INTEGER NOT NULL REFERENCES lunch_periods (period),
    PRIMARY KEY (run_id, student_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE seminar_assignments (
    run_id     INTEGER NOT NULL REFERENCES schedule_runs (run_id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES students (student_id) ON DELETE CASCADE,
    period     INTEGER NOT NULL,
    seminar_id INTEGER NOT NULL,
    PRIMARY KEY (run_id, student_id, period),
    UNIQUE (run_id, student_id, seminar_id),
    FOREIGN KEY (seminar_id, period) REFERENCES sessions (seminar_id, period)
) STRICT, WITHOUT ROWID;

-- The choice a student received, as it was ranked when the run was made. This is history, not a
-- copy of preferences: a student can change their choices later without rewriting old results.
-- A row exists only when the assigned seminar was one of the student's choices.
CREATE TABLE ranked_assignments (
    run_id     INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    seminar_id INTEGER NOT NULL,
    rank       INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 12),
    PRIMARY KEY (run_id, student_id, seminar_id),
    UNIQUE (run_id, student_id, rank),
    FOREIGN KEY (run_id, student_id, seminar_id)
        REFERENCES seminar_assignments (run_id, student_id, seminar_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- Foreign keys that the primary keys above do not already cover.
CREATE INDEX preferences_by_seminar ON preferences (seminar_id);
CREATE INDEX lunch_assignments_by_student ON lunch_assignments (student_id);
CREATE INDEX seminar_assignments_by_student ON seminar_assignments (student_id);
CREATE INDEX seminar_assignments_by_session ON seminar_assignments (seminar_id, period);

INSERT INTO periods (period) VALUES (1), (2), (3), (4);
INSERT INTO lunch_periods (period) VALUES (2), (3);
