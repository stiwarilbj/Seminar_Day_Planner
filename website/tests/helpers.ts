import { readFileSync } from "node:fs";
import { PlannerDatabase } from "../src/database/planner-database";
import { savePlannerDetails, saveSeminar, saveStudent } from "../src/database/repository";
import { fillWithDemo } from "../src/demo";
import type { SeminarInput, Solution, StudentInput } from "../src/domain/types";

const ROOT = new URL("../../", import.meta.url);

export const readRepositoryFile = (path: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(path, ROOT)));

export const readFixture = (name: string): Uint8Array =>
  readRepositoryFile(`website/tests/unit/fixtures/${name}`);

export const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

export const TITLES = ["Robotics Lab", "Film Scoring", "Climate Science", "Mock Trial"];

export const seminar = (changes: Partial<SeminarInput> = {}): SeminarInput => ({
  title: "Robotics Lab",
  presenter: "Presenter 0",
  room: "Room 0",
  capacity: 4,
  periods: [1, 2, 3, 4],
  description: "",
  ...changes,
});

export async function emptyPlanner(): Promise<PlannerDatabase> {
  const db = await PlannerDatabase.create();
  savePlannerDetails(db, {
    schoolName: "Example High School",
    eventName: "Seminar Day",
    emailDomain: "",
    responsesClose: "",
  });
  return db;
}

export function smallStudent(index: number): StudentInput {
  const start = index % TITLES.length;
  return {
    fullName: `Student ${index}`,
    email: `student${index}@example.test`,
    grade: 9 + (index % 4),
    preferences: [...TITLES.slice(start), ...TITLES.slice(0, start)],
    submittedAt: new Date(Date.UTC(2026, 7, 1, 0, index)).toISOString(),
  };
}

/** Four seminars and eight students. Every room is exactly full in periods 1 and 4. */
export async function smallPlanner(): Promise<PlannerDatabase> {
  const db = await emptyPlanner();
  for (const [index, title] of TITLES.entries()) {
    saveSeminar(db, seminar({ title, presenter: `Presenter ${index}`, room: `Room ${index}` }));
  }
  for (let index = 0; index < 8; index++) saveStudent(db, smallStudent(index));
  return db;
}

/** A valid schedule for smallPlanner, made by hand so tests can run without the solver. */
export function smallSolution(offset = 0): Solution {
  const solution: Solution = { isOptimal: true, seminars: [], lunches: [] };
  for (let index = 0; index < 8; index++) {
    const lunch = index < 4 === (offset % 2 === 0) ? 2 : 3;
    solution.lunches.push({ studentId: index + 1, period: lunch });
    for (const [step, period] of [1, 2, 3, 4].filter((item) => item !== lunch).entries()) {
      const seminarId = ((index + step + offset) % 4) + 1;
      solution.seminars.push({ studentId: index + 1, period, seminarId });
    }
  }
  return solution;
}

export async function demoPlanner(): Promise<PlannerDatabase> {
  const db = await emptyPlanner();
  await fillWithDemo(db);
  return db;
}
