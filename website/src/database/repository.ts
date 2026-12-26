/** Every question the planner asks its database, and every change it makes. */

import { byText, fold, groupBy } from "../domain/text";
import {
  type PlannerDetails,
  PlannerError,
  type Satisfaction,
  type ScheduleRun,
  type SchedulingProblem,
  type SchedulingRules,
  type Seminar,
  type SeminarInput,
  type Solution,
  type StudentInput,
} from "../domain/types";
import type { PlannerDatabase } from "./planner-database";

// Planner details

export function savePlannerDetails(db: PlannerDatabase, details: PlannerDetails): void {
  db.run(
    `INSERT INTO planner (planner_id, school_name, event_name, email_domain, responses_close)
     VALUES (1, ?, ?, ?, ?)
     ON CONFLICT (planner_id) DO UPDATE SET
       school_name = excluded.school_name,
       event_name = excluded.event_name,
       email_domain = excluded.email_domain,
       responses_close = excluded.responses_close`,
    [details.schoolName, details.eventName, details.emailDomain, details.responsesClose],
  );
}

export function getPlannerDetails(db: PlannerDatabase): PlannerDetails {
  const row = db.rows("SELECT * FROM planner")[0];
  if (!row) throw new PlannerError("This planner has not been set up.");
  return {
    schoolName: String(row.school_name),
    eventName: String(row.event_name),
    emailDomain: String(row.email_domain),
    responsesClose: String(row.responses_close),
  };
}

// Seminars

export function listSeminars(db: PlannerDatabase): Seminar[] {
  const periods = groupBy(
    db.rows("SELECT seminar_id, period FROM sessions ORDER BY seminar_id, period"),
    (row) => Number(row.seminar_id),
  );
  return db
    .rows("SELECT * FROM seminars WHERE is_active = 1")
    .map((row) => ({
      id: Number(row.seminar_id),
      title: String(row.title),
      presenter: String(row.presenter),
      room: String(row.room),
      capacity: Number(row.capacity),
      description: String(row.description),
      periods: (periods.get(Number(row.seminar_id)) ?? []).map((item) => Number(item.period)),
    }))
    .sort((a, b) => byText(a.title, b.title));
}

/** Save a seminar. Pass an id to edit, and possibly rename, one that already exists. */
export function saveSeminar(db: PlannerDatabase, input: SeminarInput, id?: number): number {
  const sameTitle = db
    .rows("SELECT seminar_id, title FROM seminars")
    .find((row) => fold(String(row.title)) === fold(input.title));
  const matchId = sameTitle && Number(sameTitle.seminar_id);
  if (id !== undefined && matchId !== undefined && matchId !== id) {
    throw new PlannerError(`Another seminar is already named "${input.title}".`);
  }

  const values = [input.title, input.presenter, input.room, input.capacity, input.description];
  let seminarId = id ?? matchId;
  if (seminarId === undefined) {
    db.run(
      "INSERT INTO seminars (title, presenter, room, capacity, description) VALUES (?, ?, ?, ?, ?)",
      values,
    );
    seminarId = db.lastId();
  } else {
    db.run(
      `UPDATE seminars
       SET title = ?, presenter = ?, room = ?, capacity = ?, description = ?, is_active = 1
       WHERE seminar_id = ?`,
      [...values, seminarId],
    );
  }

  const saved = db
    .rows("SELECT period FROM sessions WHERE seminar_id = ?", [seminarId])
    .map((row) => Number(row.period));
  for (const period of saved.filter((item) => !input.periods.includes(item))) {
    // A saved schedule that uses a removed session is no longer valid, so it goes too.
    db.run(
      `DELETE FROM schedule_runs WHERE run_id IN
         (SELECT run_id FROM seminar_assignments WHERE seminar_id = ? AND period = ?)`,
      [seminarId, period],
    );
    db.run("DELETE FROM sessions WHERE seminar_id = ? AND period = ?", [seminarId, period]);
  }
  for (const period of input.periods.filter((item) => !saved.includes(item))) {
    db.run("INSERT INTO sessions (seminar_id, period) VALUES (?, ?)", [seminarId, period]);
  }
  return seminarId;
}

/** Hide a seminar from the form and from new schedules. Importing it again restores it. */
export function removeSeminar(db: PlannerDatabase, id: number): void {
  db.run("UPDATE seminars SET is_active = 0 WHERE seminar_id = ?", [id]);
}

// Students

/** Save a student. One with the same email address is updated, never added twice. */
export function saveStudent(db: PlannerDatabase, input: StudentInput): number {
  const idByTitle = new Map(
    db
      .rows("SELECT seminar_id, title FROM seminars WHERE is_active = 1")
      .map((row) => [fold(String(row.title)), Number(row.seminar_id)]),
  );
  const unknown = input.preferences.filter((title) => !idByTitle.has(fold(title)));
  if (unknown.length > 0) {
    throw new PlannerError(`Unknown seminar choices: ${unknown.join(", ")}`);
  }

  db.run(
    `INSERT INTO students (email, full_name, grade, submitted_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (email) DO UPDATE SET
       full_name = excluded.full_name,
       grade = excluded.grade,
       submitted_at = excluded.submitted_at`,
    [input.email, input.fullName, input.grade, input.submittedAt],
  );
  const studentId = Number(
    db.value("SELECT student_id FROM students WHERE email = ?", [input.email]),
  );
  db.run("DELETE FROM preferences WHERE student_id = ?", [studentId]);
  db.runMany(
    "INSERT INTO preferences (student_id, rank, seminar_id) VALUES (?, ?, ?)",
    input.preferences.map((title, index) => [
      studentId,
      index + 1,
      idByTitle.get(fold(title)) as number,
    ]),
  );
  return studentId;
}

export interface Counts {
  students: number;
  seminars: number;
  sessions: number;
}

export function getCounts(db: PlannerDatabase): Counts {
  const row = db.rows(
    `SELECT
       (SELECT count(*) FROM students) AS students,
       (SELECT count(*) FROM seminars WHERE is_active = 1) AS seminars,
       (SELECT count(*) FROM sessions JOIN seminars USING (seminar_id) WHERE is_active = 1)
         AS sessions`,
  )[0];
  return {
    students: Number(row?.students),
    seminars: Number(row?.seminars),
    sessions: Number(row?.sessions),
  };
}

// Scheduling

export function loadSchedulingProblem(db: PlannerDatabase): SchedulingProblem {
  const preferences = groupBy(
    db.rows("SELECT student_id, seminar_id FROM preferences ORDER BY student_id, rank"),
    (row) => Number(row.student_id),
  );
  return {
    students: db
      .rows("SELECT student_id, grade FROM students ORDER BY submitted_at, student_id")
      .map((row) => ({
        id: Number(row.student_id),
        grade: Number(row.grade),
        preferences: (preferences.get(Number(row.student_id)) ?? []).map((item) =>
          Number(item.seminar_id),
        ),
      })),
    sessions: db
      .rows(
        `SELECT seminar_id, title, presenter, room, period, capacity
         FROM sessions JOIN seminars USING (seminar_id)
         WHERE is_active = 1
         ORDER BY period, title`,
      )
      .map((row) => ({
        seminarId: Number(row.seminar_id),
        title: String(row.title),
        presenter: String(row.presenter),
        room: String(row.room),
        period: Number(row.period),
        capacity: Number(row.capacity),
      })),
  };
}

export function saveSchedule(
  db: PlannerDatabase,
  solution: Solution,
  rules: SchedulingRules,
  createdAt = new Date().toISOString(),
): number {
  db.run(
    `INSERT INTO schedule_runs
       (created_at, is_optimal, prioritizes_seniors, prioritizes_early_submissions)
     VALUES (?, ?, ?, ?)`,
    [
      createdAt,
      Number(solution.isOptimal),
      Number(rules.prioritizeSeniors),
      Number(rules.prioritizeEarlierSubmissions),
    ],
  );
  const runId = db.lastId();
  if (rules.maximumSeminarSize !== null) {
    db.run("INSERT INTO run_size_limits (run_id, maximum_size) VALUES (?, ?)", [
      runId,
      rules.maximumSeminarSize,
    ]);
  }
  db.runMany(
    "INSERT INTO lunch_assignments (run_id, student_id, period) VALUES (?, ?, ?)",
    solution.lunches.map((item) => [runId, item.studentId, item.period]),
  );
  db.runMany(
    `INSERT INTO seminar_assignments (run_id, student_id, period, seminar_id)
     VALUES (?, ?, ?, ?)`,
    solution.seminars.map((item) => [runId, item.studentId, item.period, item.seminarId]),
  );
  db.run(
    `INSERT INTO ranked_assignments (run_id, student_id, seminar_id, rank)
     SELECT run_id, student_id, seminar_id, rank
     FROM seminar_assignments JOIN preferences USING (student_id, seminar_id)
     WHERE run_id = ?`,
    [runId],
  );
  return runId;
}

// Results

export function getLatestRun(db: PlannerDatabase): ScheduleRun | null {
  const row = db.rows(
    `SELECT * FROM schedule_runs LEFT JOIN run_size_limits USING (run_id)
     ORDER BY run_id DESC LIMIT 1`,
  )[0];
  if (!row) return null;
  return {
    id: Number(row.run_id),
    createdAt: String(row.created_at),
    isOptimal: row.is_optimal === 1,
    rules: {
      maximumSeminarSize: row.maximum_size === null ? null : Number(row.maximum_size),
      prioritizeSeniors: row.prioritizes_seniors === 1,
      prioritizeEarlierSubmissions: row.prioritizes_early_submissions === 1,
    },
  };
}

/** Counts of the best choice each student received in a run. */
export function getSatisfaction(db: PlannerDatabase, runId: number): Satisfaction {
  const row = db.rows(
    `WITH best AS (
       SELECT student_id, min(rank) AS rank
       FROM lunch_assignments LEFT JOIN ranked_assignments USING (run_id, student_id)
       WHERE run_id = ?1
       GROUP BY student_id
     )
     SELECT
       count(*) AS total,
       count(*) FILTER (WHERE rank = 1) AS first,
       count(*) FILTER (WHERE rank = 2) AS second,
       count(*) FILTER (WHERE rank = 3) AS third,
       count(*) FILTER (WHERE rank >= 4) AS lower,
       count(*) FILTER (WHERE rank IS NULL) AS unranked,
       (SELECT count(*) FROM lunch_assignments WHERE run_id = ?1 AND period = 2) AS lunch_2,
       (SELECT count(*) FROM lunch_assignments WHERE run_id = ?1 AND period = 3) AS lunch_3
     FROM best`,
    [runId],
  )[0];
  return {
    studentsTotal: Number(row?.total),
    firstChoice: Number(row?.first),
    secondChoice: Number(row?.second),
    thirdChoice: Number(row?.third),
    fourthOrLower: Number(row?.lower),
    unranked: Number(row?.unranked),
    lunchPeriod2: Number(row?.lunch_2),
    lunchPeriod3: Number(row?.lunch_3),
  };
}

export interface Activity {
  studentId: number;
  student: string;
  email: string;
  grade: number;
  period: number;
  /** null for lunch. */
  seminar: {
    id: number;
    title: string;
    presenter: string;
    room: string;
    capacity: number;
    /** null when the student did not choose this seminar. */
    rank: number | null;
  } | null;
}

/** Every student's activity in every period, ordered by student name and then period. */
export function listActivities(db: PlannerDatabase, runId: number): Activity[] {
  return db
    .rows(
      `SELECT student_id, full_name, email, grade, period,
              seminar_id, title, presenter, room, capacity, rank
       FROM (
         SELECT student_id, period, NULL AS seminar_id, NULL AS rank
         FROM lunch_assignments WHERE run_id = ?1
         UNION ALL
         SELECT student_id, period, seminar_id, rank
         FROM seminar_assignments LEFT JOIN ranked_assignments USING (run_id, student_id, seminar_id)
         WHERE run_id = ?1
       )
       JOIN students USING (student_id)
       LEFT JOIN seminars USING (seminar_id)`,
      [runId],
    )
    .map((row) => ({
      studentId: Number(row.student_id),
      student: String(row.full_name),
      email: String(row.email),
      grade: Number(row.grade),
      period: Number(row.period),
      seminar:
        row.seminar_id === null
          ? null
          : {
              id: Number(row.seminar_id),
              title: String(row.title),
              presenter: String(row.presenter),
              room: String(row.room),
              capacity: Number(row.capacity),
              rank: row.rank === null ? null : Number(row.rank),
            },
    }))
    .sort(
      (a, b) => byText(a.student, b.student) || a.studentId - b.studentId || a.period - b.period,
    );
}

export interface StudentName {
  id: number;
  fullName: string;
}

export function listStudentNames(db: PlannerDatabase): StudentName[] {
  return db
    .rows("SELECT student_id, full_name FROM students ORDER BY student_id")
    .map((row) => ({ id: Number(row.student_id), fullName: String(row.full_name) }));
}
