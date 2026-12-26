/** Turns file rows into a review table. Nothing here is saved: that happens on "Confirm". */

import { fold } from "../domain/text";
import { PlannerError, type SeminarInput, type StudentInput, type Target } from "../domain/types";
import { checkSeminar, checkStudent, type Draft } from "../domain/validation";
import { type Field, mapColumns } from "./columns";
import { closestSeminar } from "./matching";
import { type FileRecord, isBlank } from "./records";
import { parseCapacity, parseGrade, parsePeriods, parseTimestamp } from "./values";

export type RowStatus = "valid" | "warning" | "error";

interface PreviewRow<T> {
  rowNumber: number;
  status: RowStatus;
  messages: string[];
  /** What was read, shown in the review table even when it cannot be used. */
  draft: Draft<T>;
  /** Ready to save, or null when the row has an error. */
  value: T | null;
}

export type StudentRow = PreviewRow<StudentInput>;
export type SeminarRow = PreviewRow<SeminarInput>;

interface PreviewDetails {
  /** Each column in the file and what it was matched to. */
  columns: Map<string, Field | "ignored">;
  readyCount: number;
  warningCount: number;
  errorCount: number;
}

export type ImportPreview = PreviewDetails &
  ({ target: "student"; rows: StudentRow[] } | { target: "seminar"; rows: SeminarRow[] });

type Fields = Map<Field, unknown>;

function readFields(record: FileRecord, target: Target): Fields {
  const fields: Fields = new Map();
  for (const [header, field] of mapColumns([...record.keys()], target)) {
    const value = record.get(header);
    if (!isBlank(value) && !fields.has(field)) fields.set(field, value);
  }
  return fields;
}

const text = (value: unknown): string | undefined =>
  value === undefined ? undefined : String(value).trim();

function readChoices(fields: Fields): string[] {
  const listed = fields.get("preferences");
  let choices: unknown[];
  if (Array.isArray(listed)) choices = listed;
  else if (listed !== undefined) choices = String(listed).split(",");
  else {
    choices = [...fields]
      .filter(([field]) => field.startsWith("preference "))
      .sort(([a], [b]) => Number(a.split(" ")[1]) - Number(b.split(" ")[1]))
      .map(([, value]) => value);
  }
  return choices.filter((choice) => !isBlank(choice)).map((choice) => String(choice).trim());
}

export function readStudent(record: FileRecord, rowNumber: number, titles: string[]): StudentRow {
  const fields = readFields(record, "student");
  const messages: string[] = [];
  let status: RowStatus = "valid";
  const warn = (message: string) => {
    messages.push(message);
    if (status === "valid") status = "warning";
  };
  const fail = (message: string) => {
    messages.push(message);
    status = "error";
  };

  const names = [text(fields.get("first_name")), text(fields.get("last_name"))].filter(Boolean);
  const draft: Draft<StudentInput> = {
    fullName: text(fields.get("full_name")) ?? (names.length > 0 ? names.join(" ") : undefined),
    email: text(fields.get("email")),
    grade: fields.has("grade") ? parseGrade(fields.get("grade")) : undefined,
  };

  if (fields.has("submitted_at")) {
    const time = parseTimestamp(fields.get("submitted_at"));
    if (time) draft.submittedAt = time;
    else warn(`Could not read the time '${fields.get("submitted_at")}'. Using now.`);
  }

  const known = new Map(titles.map((title) => [fold(title), title]));
  const preferences: string[] = [];
  for (const choice of readChoices(fields)) {
    let title = known.get(fold(choice)) ?? choice;
    if (known.size > 0 && !known.has(fold(choice))) {
      const match = closestSeminar(choice, titles);
      if (match) {
        title = match;
        warn(`Mapped unknown seminar '${choice}' to '${match}'.`);
      } else {
        fail(`Unknown seminar: ${choice}`);
      }
    }
    if (preferences.some((item) => fold(item) === fold(title))) {
      warn(`'${title}' was chosen twice. Kept the higher rank.`);
    } else {
      preferences.push(title);
    }
  }
  draft.preferences = preferences;

  const checked = checkStudent(draft);
  for (const message of checked.errors) fail(message);
  const value = (status as RowStatus) === "error" ? null : checked.value;
  return { rowNumber, status, messages, draft: checked.value ?? draft, value };
}

export function readSeminar(record: FileRecord, rowNumber: number): SeminarRow {
  const fields = readFields(record, "seminar");
  const draft: Draft<SeminarInput> = {
    title: text(fields.get("title")),
    presenter: text(fields.get("presenter")),
    room: text(fields.get("room")),
    description: text(fields.get("description")) ?? "",
    capacity: fields.has("capacity") ? parseCapacity(fields.get("capacity")) : undefined,
    periods: fields.has("periods") ? parsePeriods(fields.get("periods")) : undefined,
  };
  const { value, errors } = checkSeminar(draft);
  return {
    rowNumber,
    status: value ? "valid" : "error",
    messages: errors,
    draft: value ?? draft,
    value,
  };
}

/** Students can submit a form twice. The last row is saved last, so it wins. */
function flagRepeatResponses(rows: StudentRow[]): void {
  const emailOf = (row: StudentRow) => fold(String(row.draft.email ?? ""));
  const lastRow = new Map(rows.map((row) => [emailOf(row), row.rowNumber]));
  for (const row of rows) {
    const winner = lastRow.get(emailOf(row));
    if (emailOf(row) === "" || winner === row.rowNumber) continue;
    if (row.status === "valid") row.status = "warning";
    row.messages.push(`Same email as row ${winner}. Row ${winner} will be used.`);
  }
}

export function makePreview(
  target: Target,
  rows: StudentRow[] | SeminarRow[],
  columns: PreviewDetails["columns"],
): ImportPreview {
  const count = (status: RowStatus) => rows.filter((row) => row.status === status).length;
  return {
    target,
    rows,
    columns,
    readyCount: rows.length - count("error"),
    warningCount: count("warning"),
    errorCount: count("error"),
  } as ImportPreview;
}

export function previewRecords(
  records: FileRecord[],
  target: Target,
  titles: string[],
  firstRow: number,
): ImportPreview {
  const headers = [...(records[0]?.keys() ?? [])];
  const columns = mapColumns(headers, target);
  const other: Target = target === "student" ? "seminar" : "student";
  if (mapColumns(headers, other).size > columns.size) {
    const tab = other === "student" ? "Students" : "Seminars";
    throw new PlannerError(
      `This looks like a ${other}s file. Switch to ${tab} at the top, then upload it again.`,
    );
  }

  const filled = records
    .map((record, index) => ({ record, rowNumber: index + firstRow }))
    .filter(({ record }) => [...record.values()].some((value) => !isBlank(value)));
  if (filled.length === 0) {
    throw new PlannerError(`No ${target} rows were found in this file.`);
  }

  const allColumns = new Map(
    headers.map((header) => [header, columns.get(header) ?? ("ignored" as const)]),
  );
  if (target === "seminar") {
    const rows = filled.map(({ record, rowNumber }) => readSeminar(record, rowNumber));
    return makePreview(target, rows, allColumns);
  }
  const rows = filled.map(({ record, rowNumber }) => readStudent(record, rowNumber, titles));
  flagRepeatResponses(rows);
  return makePreview(target, rows, allColumns);
}
