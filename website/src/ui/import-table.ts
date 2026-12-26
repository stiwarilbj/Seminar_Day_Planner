/** The rows of an import as the review table shows them. */

import type { Target } from "../domain/types";
import type { ImportPreview, RowStatus } from "../ingestion/preview";
import type { Column } from "./components/data-table";

export interface ReviewRow {
  id: number;
  status: string;
  notes: string;
  /** The student's name or the seminar's title. */
  name: string;
  email: string;
  grade: string;
  choice1: string;
  choice2: string;
  choice3: string;
  presenter: string;
  room: string;
  capacity: string;
  periods: string;
}

const EMPTY_ROW: Omit<ReviewRow, "id" | "status" | "notes" | "name"> = {
  email: "",
  grade: "",
  choice1: "",
  choice2: "",
  choice3: "",
  presenter: "",
  room: "",
  capacity: "",
  periods: "",
};

const STATUS_NAMES: Record<RowStatus, string> = {
  valid: "Valid",
  warning: "Warning",
  error: "Error",
};

export const REVIEW_COLUMNS: Record<Target, Column<ReviewRow>[]> = {
  student: [
    { key: "id", label: "Row" },
    { key: "status", label: "Status" },
    { key: "name", label: "Student" },
    { key: "notes", label: "Review note", isWide: true },
    { key: "email", label: "Email" },
    { key: "grade", label: "Grade" },
    { key: "choice1", label: "Choice 1" },
    { key: "choice2", label: "Choice 2" },
    { key: "choice3", label: "Choice 3" },
  ],
  seminar: [
    { key: "id", label: "Row" },
    { key: "status", label: "Status" },
    { key: "name", label: "Seminar" },
    { key: "notes", label: "Review note", isWide: true },
    { key: "presenter", label: "Presenter" },
    { key: "room", label: "Room" },
    { key: "capacity", label: "Capacity" },
    { key: "periods", label: "Periods" },
  ],
};

/** A value that was read from a file but has not passed its checks can be anything. */
const show = (value: unknown): string => {
  if (value === undefined || value === null) return "";
  return Array.isArray(value) ? value.join(", ") : String(value);
};

export function reviewRows(preview: ImportPreview, isIssuesOnly: boolean): ReviewRow[] {
  const toRow = (row: ImportPreview["rows"][number]) => ({
    ...EMPTY_ROW,
    id: row.rowNumber,
    status: STATUS_NAMES[row.status],
    notes: row.messages.join(" "),
  });
  const rows =
    preview.target === "student"
      ? preview.rows.map((row) => {
          const choices = Array.isArray(row.draft.preferences) ? row.draft.preferences : [];
          return {
            ...toRow(row),
            name: show(row.draft.fullName) || "Needs attention",
            email: show(row.draft.email),
            grade: show(row.draft.grade),
            choice1: show(choices[0]),
            choice2: show(choices[1]),
            choice3: show(choices[2]),
          };
        })
      : preview.rows.map((row) => ({
          ...toRow(row),
          name: show(row.draft.title) || "Needs attention",
          presenter: show(row.draft.presenter),
          room: show(row.draft.room),
          capacity: show(row.draft.capacity),
          periods: show(row.draft.periods),
        }));
  return isIssuesOnly ? rows.filter((row) => row.notes !== "") : rows;
}
