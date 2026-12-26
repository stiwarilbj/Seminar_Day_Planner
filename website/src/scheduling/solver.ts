/**
 * Builds the schedule with HiGHS, an exact optimizer. No guessing: "optimal" means it proved
 * that no better schedule exists.
 *
 * Every student gets a 0-or-1 variable per session and per lunch period. The rows below are the
 * hard rules. The goals are solved one at a time, most important first, and each answer is
 * locked in before the next goal is considered:
 *
 *   1. As many students as possible receive a seminar they ranked.
 *   2. As many students as possible receive their first or second choice.
 *   3. The most preference points (100 for a 1st choice, 60 for a 2nd, and so on).
 *   4. Between equal schedules, favor higher grades, then earlier submissions.
 *
 * This is the same model as solver.py in the Python app, and tests compare their scores.
 */

import type { Highs, Model } from "highs";
import {
  LUNCH_PERIODS,
  PERIODS,
  PREFERENCE_WEIGHTS,
  RANDOM_SEED,
  SOLVER_TIME_LIMIT_SECONDS,
} from "../domain/rules";
import type { SchedulingRules, SchedulingStudent, Solution, SolverOutcome } from "../domain/types";
import { seatLimit } from "./preflight";

/** Numbers only. Names, email addresses, titles, and rooms never reach the solver. */
export interface SolverRequest {
  students: SchedulingStudent[];
  sessions: { seminarId: number; period: number; capacity: number }[];
  rules: SchedulingRules;
}

export interface SolverResponse {
  outcome: SolverOutcome;
  /** null unless the outcome is "optimal" or "feasible". */
  solution: Solution | null;
}

interface Goals {
  anyRanked: Float64Array;
  topTwo: Float64Array;
  points: Float64Array;
  tieBreak: Float64Array;
}

class RowBuilder {
  readonly starts = [0];
  readonly indices: number[] = [];
  readonly values: number[] = [];
  readonly lower: number[] = [];
  readonly upper: number[] = [];

  /** Require minimum <= the sum of these variables <= maximum. */
  add(columns: number[], minimum: number, maximum: number, last = 1): void {
    this.indices.push(...columns);
    this.values.push(...columns.map((_, i) => (i === columns.length - 1 ? last : 1)));
    this.starts.push(this.indices.length);
    this.lower.push(minimum);
    this.upper.push(maximum);
  }
}

/** Where each of a student's variables sits. Every student has the same block of columns. */
class Layout {
  readonly #sessions: number;
  readonly width: number;

  constructor(sessions: number) {
    this.#sessions = sessions;
    this.width = sessions + LUNCH_PERIODS.length + 2;
  }
  session = (student: number, session: number) => student * this.width + session;
  lunch = (student: number, lunch: number) => student * this.width + this.#sessions + lunch;
  anyRanked = (student: number) => (student + 1) * this.width - 2;
  topTwo = (student: number) => (student + 1) * this.width - 1;
}

function buildRows({ students, sessions, rules }: SolverRequest, at: Layout): RowBuilder {
  const rows = new RowBuilder();
  const sessionsWhere = (test: (session: SolverRequest["sessions"][number]) => boolean) =>
    sessions.flatMap((session, index) => (test(session) ? [index] : []));
  const byPeriod = PERIODS.map((period) => sessionsWhere((item) => item.period === period));
  const bySeminar = new Map(
    [...new Set(sessions.map((item) => item.seminarId))].map((id) => [
      id,
      sessionsWhere((item) => item.seminarId === id),
    ]),
  );

  for (const [s, student] of students.entries()) {
    // Exactly one activity in every period, and exactly one lunch.
    for (const [index, period] of PERIODS.entries()) {
      const columns = (byPeriod[index] ?? []).map((k) => at.session(s, k));
      const lunch = (LUNCH_PERIODS as readonly number[]).indexOf(period);
      if (lunch >= 0) columns.push(at.lunch(s, lunch));
      rows.add(columns, 1, 1);
    }
    rows.add(
      LUNCH_PERIODS.map((_, lunch) => at.lunch(s, lunch)),
      1,
      1,
    );
    // Never the same seminar twice.
    for (const offered of bySeminar.values()) {
      if (offered.length > 1) {
        rows.add(
          offered.map((k) => at.session(s, k)),
          0,
          1,
        );
      }
    }
    // These two flags can only be 1 when the student really receives such a choice.
    const received = (choices: number[]) =>
      choices.flatMap((id) => (bySeminar.get(id) ?? []).map((k) => at.session(s, k)));
    rows.add([...received(student.preferences), at.anyRanked(s)], 0, Infinity, -1);
    rows.add([...received(student.preferences.slice(0, 2)), at.topTwo(s)], 0, Infinity, -1);
  }

  // No seminar is over capacity.
  for (const [k, session] of sessions.entries()) {
    rows.add(
      students.map((_, s) => at.session(s, k)),
      0,
      seatLimit(session.capacity, rules.maximumSeminarSize),
    );
  }
  // The two lunch groups differ by at most one student.
  rows.add(
    students.map((_, s) => at.lunch(s, 0)),
    Math.floor(students.length / 2),
    Math.ceil(students.length / 2),
  );
  return rows;
}

/** Decides who wins when two schedules are otherwise equal. `order` counts from 0, earliest first. */
export function tieBreakPriority(
  grade: number,
  order: number,
  studentCount: number,
  rules: SchedulingRules,
): number {
  const gradePoints = (grade - 8) * studentCount * (rules.prioritizeSeniors ? 3 : 1);
  const timePoints = (studentCount - order) * (rules.prioritizeEarlierSubmissions ? 2 : 1);
  return gradePoints + timePoints;
}

function buildGoals({ students, sessions, rules }: SolverRequest, at: Layout): Goals {
  const count = students.length;
  const empty = () => new Float64Array(count * at.width);
  const goals: Goals = { anyRanked: empty(), topTwo: empty(), points: empty(), tieBreak: empty() };
  for (const [s, student] of students.entries()) {
    goals.anyRanked[at.anyRanked(s)] = 1;
    goals.topTwo[at.topTwo(s)] = 1;
    const priority = tieBreakPriority(student.grade, s, count, rules);
    for (const [k, session] of sessions.entries()) {
      const choice = student.preferences.indexOf(session.seminarId);
      if (choice < 0) continue;
      goals.points[at.session(s, k)] = PREFERENCE_WEIGHTS[choice] ?? 1;
      goals.tieBreak[at.session(s, k)] = priority;
    }
  }
  return goals;
}

const total = (goal: Float64Array, chosen: Float64Array): number =>
  goal.reduce((sum, points, column) => sum + points * (chosen[column] ?? 0), 0);

/** Solve each goal in turn. Returns the best choices found and whether every goal was proved. */
function optimize(
  highs: Highs,
  model: Model,
  goals: Float64Array[],
  timeLimitSeconds: number,
): { outcome: SolverOutcome; chosen: Float64Array | null } {
  const { modelStatus } = highs.constants;
  const deadline = Date.now() + timeLimitSeconds * 1000;
  let chosen: Float64Array | null = null;

  for (const goal of goals) {
    const secondsLeft = (deadline - Date.now()) / 1000;
    if (secondsLeft <= 0) return { outcome: chosen ? "feasible" : "unknown", chosen };

    model.changeColsCost({ kind: "range", from: 0, to: goal.length - 1 }, goal);
    if (chosen) model.setSolution({ colValue: chosen });
    model.zeroAllClocks();
    model.options.set("time_limit", secondsLeft);
    model.run();

    const status = model.getModelStatus();
    if (status === modelStatus.infeasible) return { outcome: "infeasible", chosen: null };
    const solved = status === modelStatus.optimal;
    if (!solved && status !== modelStatus.timeLimit) return { outcome: "unknown", chosen };

    // Out of time with nothing usable from this goal: keep the answer from the one before.
    const { feasible } = highs.constants.solutionStatus;
    const found =
      model.info.get("primal_solution_status") === feasible
        ? model.getSolution().colValue.map(Math.round)
        : null;
    if (found && (!chosen || total(goal, found) >= total(goal, chosen))) chosen = found;
    if (!solved || !chosen) return { outcome: chosen ? "feasible" : "unknown", chosen };

    // Lock this goal in. Every score is a whole number, so half a point of slack is safe.
    const columns = [...goal.keys()].filter((column) => goal[column] !== 0);
    model.addRow(total(goal, chosen) - 0.5, highs.infinity, {
      indices: columns,
      values: columns.map((column) => goal[column] as number),
    });
  }
  return { outcome: "optimal", chosen };
}

export function solveSchedule(
  highs: Highs,
  request: SolverRequest,
  timeLimitSeconds = SOLVER_TIME_LIMIT_SECONDS,
): SolverResponse {
  const { students, sessions } = request;
  const at = new Layout(sessions.length);
  const columnCount = students.length * at.width;
  const rows = buildRows(request, at);
  const goals = buildGoals(request, at);

  const model = highs.createModel({
    sense: highs.constants.objectiveSense.maximize,
    numCols: columnCount,
    numRows: rows.lower.length,
    colCost: new Float64Array(columnCount),
    colLower: new Float64Array(columnCount),
    colUpper: new Float64Array(columnCount).fill(1),
    rowLower: rows.lower,
    rowUpper: rows.upper,
    matrix: {
      format: "csr",
      numCols: columnCount,
      numRows: rows.lower.length,
      starts: rows.starts,
      indices: rows.indices,
      values: rows.values,
    },
    integrality: new Int32Array(columnCount).fill(highs.constants.variableType.integer),
  });
  try {
    // Scores are whole numbers, so a gap under 1 means the answer is exact.
    model.options.set({
      output_flag: false,
      random_seed: RANDOM_SEED,
      mip_rel_gap: 0,
      mip_abs_gap: 0.99,
    });
    const { outcome, chosen } = optimize(
      highs,
      model,
      [goals.anyRanked, goals.topTwo, goals.points, goals.tieBreak],
      timeLimitSeconds,
    );
    if (!chosen) return { outcome, solution: null };

    const isChosen = (column: number) => chosen[column] === 1;
    return {
      outcome,
      solution: {
        isOptimal: outcome === "optimal",
        seminars: students.flatMap((student, s) =>
          sessions.flatMap(({ period, seminarId }, k) =>
            isChosen(at.session(s, k)) ? [{ studentId: student.id, period, seminarId }] : [],
          ),
        ),
        lunches: students.flatMap((student, s) =>
          LUNCH_PERIODS.flatMap((period, lunch) =>
            isChosen(at.lunch(s, lunch)) ? [{ studentId: student.id, period }] : [],
          ),
        ),
      },
    };
  } finally {
    model.dispose();
  }
}
