# School Guide

Details behind the steps in the [README](../README.md#use-it-for-your-school).

## Google Form questions

| Question title | Type |
| --- | --- |
| *(email)* | Turn on **Settings > Responses > Collect email addresses** |
| `Full name` | Short answer |
| `Grade` | Multiple choice: 9, 10, 11, 12 |
| `1st choice` | Dropdown of your seminar titles |
| `2nd choice` to `6th choice` | The same dropdown, five more times |

Copy the titles exactly as they appear in your seminars file, because the app matches choices by title. Import the seminars before the responses.

## Checking the form's output

After you upload the responses, tick **Issues only** to see the rows that need a look.

- **Warning**: the app handled it, such as a misspelled title. Read the note to be sure it guessed right.
- **Error**: the row cannot be used. Fix that row in the file and upload it again. If the file is a ZIP, open it and edit the CSV inside.

**Late responses.** Download the responses again and upload the whole file. Students are matched by email, so nobody is added twice. Then generate the schedule again.

**Students who did not respond.** Only students in the file get a schedule. Add a row for each missing student with a name, email, grade, and at least one choice. [`templates/form_responses_template.csv`](../templates/form_responses_template.csv) has the right columns, and you can upload it as a separate file.

## What is in the exported ZIP

| Item | Use |
| --- | --- |
| `student_schedules/` | One PDF per student |
| `attendance/` | One list per seminar, in a folder for each period |
| `seminar_day_schedule.xlsx` | The full schedule. `master_schedule.csv` has the same table |
| `assignment_audit.csv` | Every assignment, with the choice number each student got |

## Built-in student form

Students on the school network can use the app's own form instead of a Google Form.

1. In `.env`, set `HOST=0.0.0.0`, and change `STAFF_PASSWORD` and `SESSION_SECRET`. The app will not start on a network with the example values.
2. Restart the app and keep it running while the form is open.
3. Students open `http://YOUR-COMPUTER-IP:8080/submit`.

Responses are saved straight into the planner, so there is no file to upload.

## Your data

Everything is saved in `runtime/database/seminar_day.db`. Git ignores it, along with `.env` and your exports.

Stop the app first, then work with **all** the files in that folder whose names start with `seminar_day.db`. There can be up to three.

- **Back up**: copy them.
- **Start over**: delete them.

Older versions loaded the demo into this same file. If you see fictional students, start over.

## Common problems

| Problem | Fix |
| --- | --- |
| `No module named seminar_day_planner` | Go to the project folder, activate `.venv`, and run `python -m pip install -e .` |
| Port or address already in use | Add `--port 8090` to the start command |
| "Period 1 needs … seminar seats" | Raise capacities, or add seminars in that period |
| Two seminars in one room, or one presenter in two seminars | Edit one of them on the **Seminars** page |
| Generating is slow | Normal for large schools. It stops after about a minute with the best schedule found |
