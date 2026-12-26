import { expect, test } from "vitest";
import { PlannerDatabase } from "../../src/database/planner-database";
import {
  getCounts,
  getLatestRun,
  getPlannerDetails,
  getSatisfaction,
  listActivities,
  listSeminars,
  loadSchedulingProblem,
  removeSeminar,
  saveSchedule,
  saveSeminar,
  saveStudent,
} from "../../src/database/repository";
import { validateSchedule } from "../../src/scheduling/validate";
import { bytes, seminar, smallPlanner, smallSolution, smallStudent, TITLES } from "../helpers";

const rules = {
  maximumSeminarSize: null,
  prioritizeSeniors: false,
  prioritizeEarlierSubmissions: false,
};
const titles = (db: PlannerDatabase) => listSeminars(db).map((item) => item.title);
const idOf = (db: PlannerDatabase, title: string) =>
  listSeminars(db).find((item) => item.title === title)?.id as number;

test("a schedule can be saved, read back, and checked", async () => {
  const db = await smallPlanner();
  expect(getLatestRun(db)).toBeNull();
  const id = saveSchedule(db, smallSolution(), { ...rules, maximumSeminarSize: 6 });
  expect(getLatestRun(db)).toMatchObject({
    id,
    isOptimal: true,
    rules: { ...rules, maximumSeminarSize: 6 },
  });
  expect(validateSchedule(db, id)).toEqual([]);
  expect(listActivities(db, id)).toHaveLength(8 * 4);
  expect(getSatisfaction(db, id)).toEqual({
    studentsTotal: 8,
    firstChoice: 8,
    secondChoice: 0,
    thirdChoice: 0,
    fourthOrLower: 0,
    unranked: 0,
    lunchPeriod2: 4,
    lunchPeriod3: 4,
  });
});

test("results remember the choices as they were when the schedule was made", async () => {
  const db = await smallPlanner();
  const id = saveSchedule(db, smallSolution(), rules);
  const before = getSatisfaction(db, id);
  saveStudent(db, { ...smallStudent(0), preferences: ["Mock Trial"] });
  expect(getSatisfaction(db, id)).toEqual(before);
});

test("removing a period deletes schedules that used it", async () => {
  const db = await smallPlanner();
  saveSchedule(db, smallSolution(), rules);
  saveSeminar(db, seminar({ periods: [1, 2] }));
  expect(getLatestRun(db)).toBeNull();
  expect(db.value("SELECT count(*) FROM seminar_assignments")).toBe(0);
  expect(listSeminars(db).find((item) => item.title === "Robotics Lab")?.periods).toEqual([1, 2]);
});

test("renaming a seminar does not create a second one", async () => {
  const db = await smallPlanner();
  const id = idOf(db, "Robotics Lab");
  saveSeminar(db, seminar({ title: "Robotics" }), id);
  expect(titles(db)).toEqual(["Climate Science", "Film Scoring", "Mock Trial", "Robotics"]);
  expect(() => saveSeminar(db, seminar({ title: "MOCK TRIAL" }), id)).toThrow("already named");
});

test("a removed seminar is hidden until it is imported again", async () => {
  const db = await smallPlanner();
  const run = saveSchedule(db, smallSolution(), rules);
  removeSeminar(db, idOf(db, "Mock Trial"));
  expect(titles(db)).not.toContain("Mock Trial");
  expect(getCounts(db)).toEqual({ students: 8, seminars: 3, sessions: 12 });
  expect(loadSchedulingProblem(db).sessions).toHaveLength(12);
  expect(validateSchedule(db, run)).toContain("Mock Trial is no longer offered in period 1.");
  saveSeminar(db, seminar({ title: "mock trial" }));
  expect(titles(db)).toContain("mock trial");
});

test("a student with the same email is updated, not added twice", async () => {
  const db = await smallPlanner();
  saveStudent(db, { ...smallStudent(0), grade: 12, preferences: ["film scoring"] });
  expect(getCounts(db).students).toBe(8);
  expect(loadSchedulingProblem(db).students[0]).toMatchObject({ grade: 12, preferences: [2] });
  expect(() => saveStudent(db, { ...smallStudent(0), preferences: ["Knitting"] })).toThrow(
    "Unknown seminar choices: Knitting",
  );
});

test("a failed change leaves nothing behind", async () => {
  const db = await smallPlanner();
  expect(() =>
    db.transaction(() => {
      saveSeminar(db, seminar({ title: "New", room: "New" }));
      saveStudent(db, { ...smallStudent(0), preferences: ["Knitting"] });
    }),
  ).toThrow();
  expect(titles(db)).toEqual([...TITLES].sort());
});

test("the database itself refuses impossible data", async () => {
  const db = await smallPlanner();
  const refuses = (sql: string) => expect(() => db.run(sql)).toThrow(/constraint/i);
  refuses("INSERT INTO students VALUES (99, 'x@y.zz', 'Name', 8, '2026')"); // Grade 8
  refuses("INSERT INTO students VALUES (99, 'STUDENT0@example.test', 'Name', 9, '2026')");
  refuses("INSERT INTO sessions VALUES (1, 5)"); // There is no period 5
  refuses("INSERT INTO preferences VALUES (1, 5, 1)"); // Ranked twice
  const run = saveSchedule(db, smallSolution(), rules);
  refuses(`UPDATE lunch_assignments SET period = 1 WHERE run_id = ${run}`); // Not a lunch period
  refuses(`UPDATE seminars SET capacity = 0`);
});

test("a planner survives being saved and reopened", async () => {
  const db = await smallPlanner();
  saveSchedule(db, smallSolution(), rules);
  const copy = await PlannerDatabase.open(db.export());
  expect(getPlannerDetails(copy).schoolName).toBe("Example High School");
  expect(getCounts(copy)).toEqual(getCounts(db));
  expect(getLatestRun(copy)).toEqual(getLatestRun(db));
  saveSeminar(copy, seminar({ title: "Added later", room: "New" }));
  expect(getCounts(db).seminars).toBe(4);
});

test("files that are not a planner are refused", async () => {
  await expect(PlannerDatabase.open(bytes("hello"))).rejects.toThrow("not a Seminar Day Planner");
  const damaged = (await smallPlanner()).export();
  damaged.fill(0xff, 4096, 12_288);
  await expect(PlannerDatabase.open(damaged)).rejects.toThrow("is damaged");
  const newer = await smallPlanner();
  newer.run("PRAGMA user_version = 99");
  await expect(PlannerDatabase.open(newer.export())).rejects.toThrow("newer version");
});
