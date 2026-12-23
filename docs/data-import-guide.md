# Import Formats

For the normal steps, see the [README](../README.md#use-it-for-your-school). This page lists everything the importer accepts. Every import shows a review table, and nothing is saved until you confirm it.

## Students

Capital letters, spaces, and punctuation in column names do not matter. Extra columns are ignored.

| Field | Required | Accepted column names |
| --- | --- | --- |
| Name | Yes | `Full name`, `Name`, `Student name`, or `First name` and `Last name` |
| Email | Yes | `Email`, `Email address`, `School email` |
| Grade | Yes | `Grade`, `Grade level`. Values such as `12`, `12th grade`, and `Senior` all work |
| Choices | At least one | `1st choice`, `First choice`, `Choice 1`, `Pref 1`, `Preference 1`, and so on |
| Time | No | `Timestamp`, `Submitted at`. Only used to break ties |
| Student ID | No | `Student ID` |

Whole questions also work, such as `What grade are you in?` or `What is your second choice?`.

## Seminars

| Field | Required | Accepted column names |
| --- | --- | --- |
| Title | Yes | `Title`, `Seminar`, `Seminar name`, `Class name` |
| Presenter | Yes | `Presenter`, `Teacher`, `Speaker` |
| Room | Yes | `Room`, `Room number`, `Location` |
| Capacity | Yes | `Capacity`, `Max students`, `Class size` |
| Periods | Yes | `Periods`, `Available periods`. Use `1,2,3,4`, `2-4`, or `all` |
| Description | No | `Description` |

In a hand-written CSV, put quotes around the periods: `"1,2,3,4"`. Excel and Google Sheets do this for you.

## File types

- **CSV, TSV, or a ZIP holding one CSV**: including the ZIP Google Forms downloads.
- **Excel** (`.xlsx`, `.xlsm`): the first worksheet.
- **JSON**: a list of objects, or an object containing `students`, `seminars`, or `rows`.
- **SQLite**: the table named `students` or `seminars`, or else the first table.
- **Pasted text**: one record per line, in exactly this form:

```text
Maya Anderson, grade 12, maya@student.example.test, wants Robotics Lab, then Film Scoring, then Climate Science
Robotics Lab with Mr. Harris in Engineering 201, capacity 18, periods 1, 2, 3, 4
```

Files can be up to 10 MB.

## Importing twice

A student with the same email, or a seminar with the same title, is updated. To rename a seminar, edit it on the **Seminars** page. Importing it under a new title would add a second one.

## Scheduling rules

The **Extra rule** box in the schedule builder understands `prioritize seniors`, `earlier submissions`, `balance lunch`, and `maximize first choices`. The last two are always on. Anything else is refused with a message, and nothing changes.
