/** Compares the website with the Python app. See generate_expected.py for how these are made. */

import loadHighs from "highs";
import { describe, expect, test } from "vitest";
import type { SchedulingProblem, StudentInput } from "../../src/domain/types";
import { safeFilename } from "../../src/exports/bundle";
import { pdfText } from "../../src/exports/pdf";
import { preferenceRank } from "../../src/ingestion/columns";
import { parseExtraRule } from "../../src/ingestion/extra-rule";
import { closestSeminar } from "../../src/ingestion/matching";
import type { ImportPreview } from "../../src/ingestion/preview";
import { previewText } from "../../src/ingestion/sentences";
import { previewUpload } from "../../src/ingestion/upload";
import { parseGrade, parsePeriods, parseTimestamp } from "../../src/ingestion/values";
import { checkBeforeScheduling } from "../../src/scheduling/preflight";
import { type SolverResponse, solveSchedule } from "../../src/scheduling/solver";
import { bytes } from "../helpers";
import recorded from "./expected.json";

interface ExpectedPreview {
  error?: string;
  columns?: Record<string, string>;
  rows?: { rowNumber: number; status: string; data: unknown; messages: string[] | null }[];
}

function comparePreview(actual: ImportPreview, expected: ExpectedPreview): void {
  expect(Object.fromEntries(actual.columns)).toEqual(expected.columns);
  const rows = actual.rows.map(({ rowNumber, status, value, messages }) => {
    const data = value && { ...value };
    if (data && "submittedAt" in data) {
      const isNow = Date.now() - Date.parse(data.submittedAt) < 3_600_000;
      if (isNow) Object.assign(data satisfies StudentInput, { submittedAt: null });
    }
    return { rowNumber, status, data, messages: status === "warning" ? messages : null };
  });
  expect(rows).toEqual(expected.rows);
}

describe("imports", () => {
  test.each(recorded.imports)("$name", async ({ filename, target, content, ...expected }) => {
    const kind = target as "student" | "seminar";
    const preview = previewUpload(filename, bytes(content), kind, recorded.titles);
    if ("error" in expected) await expect(preview).rejects.toThrow(expected.error as string);
    else comparePreview(await preview, expected as unknown as ExpectedPreview);
  });

  test.each(recorded.text)("pasted $target lines", ({ target, content, ...expected }) => {
    const preview = previewText(content, target as "student" | "seminar", recorded.titles);
    comparePreview(preview, expected as unknown as ExpectedPreview);
  });

  test("guesses the same seminar for every misspelling", () => {
    const guesses = recorded.matches.map(([choice]) => [
      choice,
      closestSeminar(choice as string, recorded.titles),
    ]);
    expect(guesses).toEqual(recorded.matches);
  });
});

test("reads headers, times, grades, and periods the same way", () => {
  const check = (cases: unknown[][], read: (text: string) => unknown) =>
    expect(cases.map(([text]) => [text, read(text as string)])).toEqual(cases);
  check(recorded.headers, preferenceRank);
  check(recorded.times, (text) => parseTimestamp(text)?.replace(/\.\d+Z$/, "Z") ?? null);
  check(recorded.grades, parseGrade);
  check(recorded.periods, parsePeriods);
});

test("understands the same extra rules", () => {
  for (const [text, settings, warnings] of recorded.rules) {
    const rule = parseExtraRule(text as string);
    const found = settings as Record<string, boolean>;
    expect(rule.recognized.map((name) => name.replaceAll(" ", "_"))).toEqual(Object.keys(found));
    expect(rule.prioritizeSeniors).toBe(found.prioritize_seniors ?? false);
    expect(rule.prioritizeEarlierSubmissions).toBe(found.prioritize_earlier_submissions ?? false);
    expect(rule.warning !== null).toBe((warnings as string[]).length > 0);
  }
});

test("writes the same names in PDFs and filenames", () => {
  for (const [text, expected] of recorded.pdfText) expect(pdfText(text as string)).toBe(expected);
  for (const [text, expected] of recorded.filenames) {
    expect(safeFilename(text as string)).toBe(expected);
  }
});

test.each(recorded.preflight)("setup check: $name", (item) => {
  const result = checkBeforeScheduling(item.problem, item.maximumSeminarSize);
  expect(result).toEqual({ errors: item.errors, warnings: item.warnings });
});

/** Score a finished schedule the way generate_expected.py does. */
function score(
  { students }: Pick<SchedulingProblem, "students">,
  rules: { prioritizeSeniors: boolean; prioritizeEarlierSubmissions: boolean },
  response: SolverResponse,
): number[] {
  const weights = [100, 60, 35, 20, 10, 5];
  const count = students.length;
  let [ranked, topTwo, points, tieBreak] = [0, 0, 0, 0];
  for (const [order, student] of students.entries()) {
    const ranks = (response.solution?.seminars ?? [])
      .filter((item) => item.studentId === student.id)
      .map((item) => student.preferences.indexOf(item.seminarId) + 1)
      .filter((rank) => rank > 0);
    const grade = (student.grade - 8) * count * (rules.prioritizeSeniors ? 3 : 1);
    const time = (count - order) * (rules.prioritizeEarlierSubmissions ? 2 : 1);
    if (ranks.length > 0) ranked++;
    if (ranks.some((rank) => rank <= 2)) topTwo++;
    points += ranks.reduce((sum, rank) => sum + (weights[rank - 1] ?? 1), 0);
    tieBreak += ranks.length * (grade + time);
  }
  return [ranked, topTwo, points, tieBreak];
}

test.concurrent.each(recorded.schedules)("schedules as well as OR-Tools: $name", async (item) => {
  const { students, sessions } = item.problem;
  const rules = {
    maximumSeminarSize: null,
    prioritizeSeniors: item.prioritizeSeniors,
    prioritizeEarlierSubmissions: item.prioritizeEarlierSubmissions,
  };
  const response = solveSchedule(await loadHighs(), { students, sessions, rules });
  expect(response.outcome).toBe("optimal");
  expect(score(item.problem, rules, response)).toEqual(item.scores);
});
