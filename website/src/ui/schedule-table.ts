/** The schedule as the table that the builder and results pages show. */

import type { PlannerDatabase } from "../database/planner-database";
import { getLatestRun, getSatisfaction, listActivities } from "../database/repository";
import { groupBy } from "../domain/text";
import type { Satisfaction, ScheduleRun } from "../domain/types";
import type { Column } from "./components/data-table";

export interface ScheduleRow {
  id: number;
  student: string;
  grade: number;
  period1: string;
  period2: string;
  period3: string;
  period4: string;
}

export interface LatestSchedule {
  run: ScheduleRun;
  satisfaction: Satisfaction;
  rows: ScheduleRow[];
}

export const SCHEDULE_COLUMNS: Column<ScheduleRow>[] = [
  { key: "student", label: "Student", isSortable: true },
  { key: "grade", label: "Grade", isSortable: true },
  { key: "period1", label: "Period 1" },
  { key: "period2", label: "Period 2" },
  { key: "period3", label: "Period 3" },
  { key: "period4", label: "Period 4" },
];

export function readLatestSchedule(db: PlannerDatabase): LatestSchedule | null {
  const run = getLatestRun(db);
  if (!run) return null;
  const students = groupBy(listActivities(db, run.id), (item) => item.studentId);
  const rows = [...students].map(([id, activities]) => {
    const during = (period: number) => {
      const activity = activities.find((item) => item.period === period);
      return activity ? (activity.seminar?.title ?? "Lunch") : "";
    };
    return {
      id,
      student: activities[0]?.student ?? "",
      grade: activities[0]?.grade ?? 0,
      period1: during(1),
      period2: during(2),
      period3: during(3),
      period4: during(4),
    };
  });
  return { run, satisfaction: getSatisfaction(db, run.id), rows };
}
