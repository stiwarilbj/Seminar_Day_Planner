# Website database

The [website](website.md) keeps a planner in a SQLite database inside the browser. The schema is [`001_initial.sql`](../website/src/database/migrations/001_initial.sql). Every table is in 1NF, 2NF, 3NF, BCNF, 4NF, and 5NF.

[`normal-forms.test.ts`](../website/tests/unit/normal-forms.test.ts) checks this against the real database. Adding a column without describing it there makes the test fail.

## Tables

```mermaid
erDiagram
    periods ||--o| lunch_periods : "can be"
    seminars ||--o{ sessions : "is offered in"
    periods ||--o{ sessions : has
    students ||--o{ preferences : ranks
    seminars ||--o{ preferences : "is ranked in"
    schedule_runs ||--o| run_size_limits : "may set"
    schedule_runs ||--o{ lunch_assignments : contains
    students ||--o{ lunch_assignments : eats
    lunch_periods ||--o{ lunch_assignments : during
    schedule_runs ||--o{ seminar_assignments : contains
    students ||--o{ seminar_assignments : attends
    sessions ||--o{ seminar_assignments : fills
    seminar_assignments ||--o| ranked_assignments : "was a choice"
```

| Table | One row is | Keys |
| --- | --- | --- |
| `planner` | The school's details. There is only one row | `planner_id` |
| `periods` | A period of the day | `period` |
| `lunch_periods` | A period that can hold lunch | `period` |
| `seminars` | A seminar | `seminar_id`, or `title` |
| `sessions` | A seminar offered in a period | `seminar_id, period` |
| `students` | A student | `student_id`, or `email` |
| `preferences` | One choice by one student | `student_id, rank`, or `student_id, seminar_id` |
| `schedule_runs` | One generated schedule | `run_id` |
| `run_size_limits` | The maximum size used for a run, if any | `run_id` |
| `lunch_assignments` | A student's lunch in a run | `run_id, student_id` |
| `seminar_assignments` | A student's seminar in a period of a run | `run_id, student_id, period`, or `run_id, student_id, seminar_id` |
| `ranked_assignments` | An assigned seminar that the student had chosen, and its rank then | `run_id, student_id, seminar_id`, or `run_id, student_id, rank` |

SQLite enforces every key in this table.

## Why each normal form holds

| Form | It asks for | How the schema meets it |
| --- | --- | --- |
| 1NF | One value per cell, and a key | A seminar's periods and a student's choices are rows, not lists. All tables are `STRICT`, and no column can be `NULL` |
| 2NF | Nothing depends on only part of a key | A seminar's room depends on the seminar alone, so it is in `seminars`, not in `sessions` |
| 3NF | Nothing depends on a column that is not a key | An assignment stores `seminar_id`. The title, room, and presenter are looked up |
| BCNF | Only keys determine anything | `preferences` has two overlapping keys, and both are enforced. No other column determines another |
| 4NF | Independent facts are not mixed in one table | The periods a seminar runs in and the students who want it are unrelated, so they are in `sessions` and `preferences` |
| 5NF | No table can be split into parts with smaller keys and joined back together | Splitting `seminar_assignments` into pairs would forget which student had which seminar in which period |

The desktop app's schema does not meet all of these. For example, it stores some lists as JSON.

## Choices worth knowing

- **Optional facts get their own table.** `run_size_limits` has a row only when a limit was set. That avoids `NULL`, which breaks the definitions above.
- **Counts and percentages are never stored.** Queries work them out, so they cannot be wrong.
- **`ranked_assignments` is history, not a copy.** It records the rank when the schedule was made. If a student changes their choices later, old results stay true.
- **Lunch is stored even though a finished schedule implies it.** It is the one period without a seminar. Storing it lets the database allow only one lunch per student, and only in a lunch period.
- **A presenter does not determine a room.** One person can lead two seminars in two rooms, so `presenter` and `room` both belong to the seminar.
- **Only needed student details are kept:** name, email, grade, submission time, and choices.
