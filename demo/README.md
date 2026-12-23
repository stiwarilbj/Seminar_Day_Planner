# Demo

A full run with 18 fictional seminars and 248 fictional students. It takes about 3 minutes.

The demo keeps its data apart from your real data and resets every time you start it. No `.env` file is needed.

[Install the app](../README.md#install) first, then pick one.

## Option A: quick look

Everything is already loaded.

```bash
python -m seminar_day_planner --demo
```

Sign in with the password `seminar-day`, then skip to [step 3](#3-make-the-schedule).

## Option B: the whole process

This starts empty, so you import the files the way a real school would.

```bash
python -m seminar_day_planner --demo empty
```

Sign in at <http://127.0.0.1:8080/staff/login> with the password `seminar-day`.

### 1. Import the seminars

1. Open **Data imports**. **Seminars** is already selected.
2. Upload `demo/seminars.csv`.
3. Click **Confirm 18 rows**.

### 2. Import the form responses

`demo/form_responses.csv` has the same layout as a Google Forms download.

1. **Students** is now selected. Upload `demo/form_responses.csv`.
2. Tick **Issues only**. Three rows have mistakes that happen in real forms:

   | Row | What happened | What the app does |
   | --- | --- | --- |
   | 6 | The student submitted twice | Uses the later response |
   | 13 | Typed "Creative Code" | Matches it to "Creative Coding" |
   | 38 | Picked one seminar twice | Keeps the higher rank |

3. Click **Confirm 249 rows**. That saves 248 students, because one responded twice.

### 3. Make the schedule

1. In **Schedule builder**, click **Generate schedule**. It takes a few seconds.
2. **Results** shows how many students got a top choice, and every student's day.
3. Click **Export schedule ZIP** and open a PDF from `student_schedules/` and one from `attendance/`.

### 4. Optional extras

- Open <http://127.0.0.1:8080/submit> to see the built-in student form.
- On **Seminars**, change a capacity or period, then generate again.

Press `Ctrl+C` in the terminal to stop.

## Ready for real data?

Start the app without `--demo` and follow [Use it for your school](../README.md#use-it-for-your-school). Blank files to fill in are in [`templates/`](../templates).
