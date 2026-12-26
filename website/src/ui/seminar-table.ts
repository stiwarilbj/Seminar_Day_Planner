/** How seminars and runs are shown in tables and summaries. */

import type { ScheduleRun, Seminar } from "../domain/types";
import type { Column } from "./components/data-table";

export interface SeminarTableRow {
  id: number;
  title: string;
  presenter: string;
  room: string;
  capacity: number;
  periods: string;
}

export const SEMINAR_COLUMNS: Column<SeminarTableRow>[] = [
  { key: "title", label: "Seminar", isSortable: true },
  { key: "presenter", label: "Presenter", isSortable: true },
  { key: "room", label: "Room", isSortable: true },
  { key: "capacity", label: "Capacity", isSortable: true },
  { key: "periods", label: "Periods" },
];

export const seminarRow = (seminar: Seminar): SeminarTableRow => ({
  id: seminar.id,
  title: seminar.title,
  presenter: seminar.presenter,
  room: seminar.room,
  capacity: seminar.capacity,
  periods: seminar.periods.join(", "),
});

export const runStatus = (run: ScheduleRun): string => (run.isOptimal ? "Optimal" : "Feasible");
