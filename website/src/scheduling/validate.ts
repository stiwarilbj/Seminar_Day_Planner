/** Checks a saved schedule from scratch, without trusting the solver that made it. */

import type { PlannerDatabase } from "../database/planner-database";
import {
  type Activity,
  listActivities,
  listStudentNames,
  loadSchedulingProblem,
} from "../database/repository";
import { isLunchPeriod, LUNCH_PERIODS, PERIODS, SEMINARS_PER_STUDENT } from "../domain/rules";
import { groupBy } from "../domain/text";

export function validateSchedule(db: PlannerDatabase, runId: number): string[] {
  const errors: string[] = [];
  const activities = listActivities(db, runId);
  const byStudent = groupBy(activities, (item) => item.studentId);

  for (const { id, fullName } of listStudentNames(db)) {
    const items = byStudent.get(id) ?? [];
    if (items.length !== PERIODS.length) {
      errors.push(`${fullName} does not have ${PERIODS.length} activities.`);
      continue;
    }
    if (new Set(items.map((item) => item.period)).size !== PERIODS.length) {
      errors.push(`${fullName} has more than one activity in a period.`);
    }
    const lunches = items.filter((item) => !item.seminar);
    if (lunches.length !== 1 || !lunches.every((item) => isLunchPeriod(item.period))) {
      errors.push(`${fullName} has an invalid lunch assignment.`);
    }
    const seminars = items.flatMap((item) => (item.seminar ? [item.seminar.id] : []));
    if (seminars.length !== SEMINARS_PER_STUDENT) {
      errors.push(`${fullName} does not have three seminars.`);
    }
    if (new Set(seminars).size !== seminars.length) {
      errors.push(`${fullName} was assigned the same seminar twice.`);
    }
  }

  // Compare with today's data, so an edit made after the run is noticed.
  const seats = new Map(
    loadSchedulingProblem(db).sessions.map((item) => [
      sessionKey(item.seminarId, item.period),
      item,
    ]),
  );
  const attendance = groupBy(
    activities.filter((item) => item.seminar),
    (item) => sessionKey(item.seminar?.id ?? 0, item.period),
  );
  for (const [key, group] of attendance) {
    const { seminar, period } = group[0] as Activity;
    const session = seats.get(key);
    if (!session) {
      errors.push(`${seminar?.title} is no longer offered in period ${period}.`);
    } else if (group.length > session.capacity) {
      errors.push(
        `${session.title} in period ${period} has ${group.length} students for ${session.capacity} seats.`,
      );
    }
  }

  const [first = 0, second = 0] = LUNCH_PERIODS.map(
    (period) => activities.filter((item) => !item.seminar && item.period === period).length,
  );
  if (Math.abs(first - second) > 1) {
    errors.push("Lunch groups differ by more than one student.");
  }
  return errors;
}

const sessionKey = (seminarId: number, period: number) => `${seminarId}:${period}`;
