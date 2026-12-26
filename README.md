# Seminar Day Planner

Students rank the seminars they want. This app gives each student three seminars and one lunch, fits everyone into the rooms, and makes the PDFs. It runs on your computer, and student data stays there.

## Use it online

Open **<https://stiwarilbj.github.io/Seminar_Day_Planner/>**. There is nothing to install. It does the same job as the app below, and student data never leaves your browser. The [website guide](docs/website.md) covers privacy, how it differs from the app, and how to publish it.

## Install

You need [Python 3.11 to 3.14](https://www.python.org/downloads/).

```bash
git clone https://github.com/stiwarilbj/Seminar_Day_Planner.git
cd Seminar_Day_Planner
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e .
```

On Windows, use `py -m venv .venv` and `.venv\Scripts\activate` for the third and fourth lines.

## Try the demo

```bash
python -m seminar_day_planner --demo
```

Sign in with the password `seminar-day`. The [demo guide](demo/README.md) walks through the whole process in 3 minutes.

## Use it for your school

1. **Set up.** Copy `.env.example` to `.env`, and set your school name and a staff password in it. Start the app with `python -m seminar_day_planner`.
2. **Add seminars.** Fill in [`templates/seminars_template.csv`](templates/seminars_template.csv). In the app, open **Data imports > Seminars** and upload it.
3. **Collect choices.** Make a Google Form with [these questions](docs/school-guide.md#google-form-questions).
4. **Bring in the form's output.** In Google Forms, open **Responses > ⋮ > Download responses (.csv)**. In the app, open **Data imports > Students** and upload that file as it is. Check the review table, then click **Confirm**.
5. **Make the schedule.** Open **Schedule builder** and click **Generate schedule**. Then open **Results** and click **Export schedule ZIP**.

### Where files go

Nothing needs to be copied into the project folder.

| File | Where it goes |
| --- | --- |
| Your seminar list | Upload in **Data imports > Seminars** |
| Google Forms download (`.csv` or `.csv.zip`) | Upload in **Data imports > Students** |
| Exported ZIP | Your browser's downloads. Holds student PDFs, attendance lists, and an Excel file |

## More help

- [School guide](docs/school-guide.md): form questions, late responses, the built-in student form, and fixes for common problems
- [Import formats](docs/data-import-guide.md): accepted columns and file types
- [Website](docs/website.md): the online version, its privacy, and how to work on it
- [Website database](docs/website-database.md): its tables, and why they are fully normalized
- [Architecture](docs/architecture.md): how the desktop app's code works, for developers
