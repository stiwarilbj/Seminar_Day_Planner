import loadHighs from "highs";
import { expect, test } from "vitest";
import { loadSchedulingProblem, saveSchedule } from "../../src/database/repository";
import type { SchedulingRules } from "../../src/domain/types";
import { solveSchedule, tieBreakPriority } from "../../src/scheduling/solver";
import { validateSchedule } from "../../src/scheduling/validate";
import { demoPlanner, smallPlanner } from "../helpers";

const rules: SchedulingRules = {
  maximumSeminarSize: null,
  prioritizeSeniors: false,
  prioritizeEarlierSubmissions: false,
};

test("the demo gets a complete, valid schedule", async () => {
  const db = await demoPlanner();
  const { outcome, solution } = solveSchedule(await loadHighs(), {
    ...loadSchedulingProblem(db),
    rules,
  });
  expect(outcome).toBe("optimal");
  if (!solution) throw new Error("No solution");
  expect(solution.seminars).toHaveLength(248 * 3);
  expect(solution.lunches).toHaveLength(248);
  const runId = db.transaction(() => saveSchedule(db, solution, rules));
  expect(validateSchedule(db, runId)).toEqual([]);
});

test("a maximum seminar size is respected, and an impossible one is reported", async () => {
  const problem = loadSchedulingProblem(await smallPlanner());
  const highs = await loadHighs();
  const solve = (maximumSeminarSize: number) =>
    solveSchedule(highs, { ...problem, rules: { ...rules, maximumSeminarSize } });

  const two = solve(2);
  expect(two.outcome).toBe("optimal");
  const sizes = new Map<string, number>();
  for (const { seminarId, period } of two.solution?.seminars ?? []) {
    const key = `${seminarId}:${period}`;
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
  }
  expect(Math.max(...sizes.values())).toBe(2);
  expect(solve(1)).toEqual({ outcome: "infeasible", solution: null });
});

test("running out of time never returns a broken schedule", async () => {
  const problem = loadSchedulingProblem(await demoPlanner());
  const highs = await loadHighs();
  for (const seconds of [0, 0.01, 0.5, 1.5, 2.5]) {
    const { outcome, solution } = solveSchedule(highs, { ...problem, rules }, seconds);
    expect(outcome === "unknown").toBe(solution === null);
    if (!solution) continue;
    expect(solution.isOptimal).toBe(outcome === "optimal");
    expect(solution.seminars).toHaveLength(248 * 3);
    expect(solution.lunches).toHaveLength(248);
  }
});

test("ties go to higher grades, then earlier submissions, as the rules ask", () => {
  const senior = { ...rules, prioritizeSeniors: true };
  const early = { ...rules, prioritizeEarlierSubmissions: true };
  expect(tieBreakPriority(12, 0, 10, rules)).toBe(50);
  expect(tieBreakPriority(12, 0, 10, senior)).toBe(130);
  expect(tieBreakPriority(12, 0, 10, early)).toBe(60);
  expect(tieBreakPriority(12, 0, 10, { ...senior, ...early, prioritizeSeniors: true })).toBe(140);
  expect(tieBreakPriority(9, 9, 10, rules)).toBe(11);
});
