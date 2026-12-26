/** Finds problems that make a schedule impossible, before the solver spends time on it. */

import { isLunchPeriod, PERIODS, SEMINARS_PER_STUDENT } from "../domain/rules";
import { fold } from "../domain/text";
import type { SchedulingProblem } from "../domain/types";

export interface Preflight {
  errors: string[];
  warnings: string[];
}

export const seatLimit = (capacity: number, maximumSeminarSize: number | null): number =>
  Math.min(capacity, maximumSeminarSize ?? capacity);

export function checkBeforeScheduling(
  { students, sessions }: SchedulingProblem,
  maximumSeminarSize: number | null = null,
): Preflight {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (students.length === 0) {
    errors.push("Import at least one student before generating a schedule.");
  }
  if (sessions.length === 0) {
    errors.push("Add seminar sessions before generating a schedule.");
    return { errors, warnings };
  }
  if (new Set(sessions.map((session) => session.seminarId)).size < SEMINARS_PER_STUDENT) {
    errors.push(`At least ${SEMINARS_PER_STUDENT} different seminars are required.`);
  }

  const seats = new Map<number, number>();
  const rooms = new Map<string, string>();
  const presenters = new Set<string>();
  for (const { period, room, presenter, title, capacity } of sessions) {
    seats.set(period, (seats.get(period) ?? 0) + seatLimit(capacity, maximumSeminarSize));

    const roomKey = `${period} ${fold(room)}`;
    const other = rooms.get(roomKey);
    if (other !== undefined) {
      errors.push(`Period ${period} has two seminars in ${room}: ${other} and ${title}.`);
    } else {
      rooms.set(roomKey, title);
    }
    const presenterKey = `${period} ${fold(presenter)}`;
    if (presenters.has(presenterKey)) {
      errors.push(`${presenter} is assigned to two seminars in period ${period}.`);
    }
    presenters.add(presenterKey);
  }

  for (const period of PERIODS) {
    // Half the students are at lunch in each lunch period.
    const needed = isLunchPeriod(period) ? Math.floor(students.length / 2) : students.length;
    const available = seats.get(period) ?? 0;
    if (available < needed) {
      errors.push(`Period ${period} needs ${needed} seminar seats but only has ${available}.`);
    }
  }

  const shortLists = students.filter(
    (student) => new Set(student.preferences).size < SEMINARS_PER_STUDENT,
  ).length;
  if (shortLists > 0) {
    warnings.push(
      `${shortLists} students ranked fewer than ${SEMINARS_PER_STUDENT} different seminars.`,
    );
  }
  return { errors, warnings };
}
