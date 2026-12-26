/**
 * Proves that every table is in 1NF, 2NF, 3NF, BCNF, 4NF, and 5NF.
 *
 * For each table we state its functional dependencies: "if you know A, you know B". The tests
 * then check three things against the real database, not against a copy of the schema:
 *
 *   1. The stated dependencies agree with the keys SQLite enforces.
 *   2. The textbook definition of each normal form holds.
 *   3. For tables whose key has several columns, a set of legal rows shows that splitting the
 *      table would lose information. That is what 4NF and 5NF ask for.
 *
 * Adding a table or column without describing it here makes the first test fail.
 */

import { beforeAll, describe, expect, test } from "vitest";
import type { PlannerDatabase } from "../../src/database/planner-database";
import { saveSchedule, saveStudent } from "../../src/database/repository";
import { smallPlanner, smallSolution, smallStudent } from "../helpers";

type Columns = readonly string[];
interface Dependency {
  from: Columns;
  to: Columns;
}
interface TableFacts {
  dependencies: Dependency[];
}

const knows = (from: string, to: string): Dependency => ({
  from: from.split(" "),
  to: to.split(" "),
});

const FACTS: Record<string, TableFacts> = {
  planner: {
    dependencies: [knows("planner_id", "school_name event_name email_domain responses_close")],
  },
  periods: { dependencies: [] },
  lunch_periods: { dependencies: [] },
  seminars: {
    dependencies: [
      knows("seminar_id", "title presenter room capacity description is_active"),
      knows("title", "seminar_id"),
    ],
  },
  sessions: { dependencies: [] },
  students: {
    dependencies: [
      knows("student_id", "email full_name grade submitted_at"),
      knows("email", "student_id"),
    ],
  },
  preferences: {
    dependencies: [knows("student_id rank", "seminar_id"), knows("student_id seminar_id", "rank")],
  },
  schedule_runs: {
    dependencies: [
      knows("run_id", "created_at is_optimal prioritizes_seniors prioritizes_early_submissions"),
    ],
  },
  run_size_limits: { dependencies: [knows("run_id", "maximum_size")] },
  lunch_assignments: { dependencies: [knows("run_id student_id", "period")] },
  seminar_assignments: {
    dependencies: [
      knows("run_id student_id period", "seminar_id"),
      knows("run_id student_id seminar_id", "period"),
    ],
  },
  ranked_assignments: {
    dependencies: [
      knows("run_id student_id seminar_id", "rank"),
      knows("run_id student_id rank", "seminar_id"),
    ],
  },
};
const TABLES = Object.keys(FACTS);

const isSubset = (a: Columns, b: Columns) => a.every((column) => b.includes(column));
const same = (a: Columns, b: Columns) => isSubset(a, b) && isSubset(b, a);
const without = (columns: Columns, column: string) => columns.filter((item) => item !== column);

/** Every column that is known once `start` is known. */
function closure(start: Columns, dependencies: Dependency[]): Columns {
  const known = new Set(start);
  for (let size = -1; size !== known.size; ) {
    size = known.size;
    for (const { from, to } of dependencies) {
      if (isSubset(from, [...known])) for (const column of to) known.add(column);
    }
  }
  return [...known];
}

function subsets(columns: Columns): Columns[] {
  const [first, ...rest] = columns;
  if (first === undefined) return [[]];
  const smaller = subsets(rest);
  return [...smaller, ...smaller.map((set) => [first, ...set])];
}

/** The smallest sets of columns that identify a row. */
function candidateKeys(columns: Columns, dependencies: Dependency[]): Columns[] {
  const superkeys = subsets(columns).filter((set) => same(closure(set, dependencies), columns));
  return superkeys.filter(
    (key) => !superkeys.some((other) => other.length < key.length && isSubset(other, key)),
  );
}

let db: PlannerDatabase;

beforeAll(async () => {
  // Rows that show what can really happen: two different schedules for the same students, who
  // changed the order of their choices in between.
  db = await smallPlanner();
  for (const offset of [0, 1]) {
    for (let index = 0; index < 8 && offset === 1; index++) {
      const student = smallStudent(index);
      const [first = "", second = "", ...others] = student.preferences;
      saveStudent(db, { ...student, preferences: [second, first, ...others] });
    }
    db.transaction(() =>
      saveSchedule(db, smallSolution(offset), {
        maximumSeminarSize: 4,
        prioritizeSeniors: false,
        prioritizeEarlierSubmissions: false,
      }),
    );
  }
  // One seminar in fewer periods, as in the demo.
  db.run(
    "INSERT INTO seminars (title, presenter, room, capacity) VALUES ('Late', 'Ms. L', 'L', 9)",
  );
  db.run("INSERT INTO sessions (seminar_id, period) VALUES (5, 4)");
});

function columnsOf(table: string) {
  return db.rows("SELECT * FROM pragma_table_info(?)", [table]).map((row) => ({
    name: String(row.name),
    type: String(row.type),
    required: row.notnull === 1,
    keyPosition: Number(row.pk),
  }));
}
const namesOf = (table: string): Columns => columnsOf(table).map((column) => column.name);
const factsOf = (table: string): Dependency[] => FACTS[table]?.dependencies ?? [];

/** The primary key and every UNIQUE constraint SQLite enforces. */
function enforcedKeys(table: string): Columns[] {
  const primary = columnsOf(table)
    .filter((column) => column.keyPosition > 0)
    .map((column) => column.name);
  const unique = db
    .rows(`SELECT name FROM pragma_index_list(?) WHERE "unique" = 1 AND origin = 'u'`, [table])
    .map((index) =>
      db
        .rows("SELECT name FROM pragma_index_info(?)", [String(index.name)])
        .map((r) => String(r.name)),
    );
  return [primary, ...unique];
}

test("every table and column in the database is described here", () => {
  const tables = db
    .rows("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .map((row) => String(row.name));
  expect(tables.sort()).toEqual([...TABLES].sort());
  for (const table of TABLES) {
    const columns = namesOf(table);
    for (const { from, to } of factsOf(table))
      expect(columns).toEqual(expect.arrayContaining([...from, ...to]));
    const inFacts = new Set(factsOf(table).flatMap(({ from, to }) => [...from, ...to]));
    const inKeys = new Set(enforcedKeys(table).flat());
    expect(columns.filter((name) => !inFacts.has(name) && !inKeys.has(name))).toEqual([]);
  }
});

describe.each(TABLES)("%s", (table) => {
  test("1NF: one plain value per cell, never NULL, and a primary key", () => {
    const { strict } = db.rows("SELECT strict FROM pragma_table_list(?)", [table])[0] ?? {};
    expect(strict).toBe(1); // SQLite then refuses values of the wrong type.
    for (const column of columnsOf(table)) {
      expect(column.required).toBe(true);
      expect(["INTEGER", "TEXT"]).toContain(column.type);
    }
    expect(enforcedKeys(table)[0]?.length).toBeGreaterThan(0);
    // Lists or JSON packed into text would break 1NF even though the type looks fine.
    for (const { name, type } of columnsOf(table)) {
      if (type !== "TEXT") continue;
      expect(db.value(`SELECT count(*) FROM ${table} WHERE ${name} GLOB '[[{]*'`)).toBe(0);
    }
  });

  test("the database enforces exactly the keys the dependencies imply", () => {
    const sort = (keys: Columns[]) => keys.map((key) => [...key].sort().join(" ")).sort();
    expect(sort(enforcedKeys(table))).toEqual(sort(candidateKeys(namesOf(table), factsOf(table))));
  });

  test("2NF: nothing depends on part of a key", () => {
    const keys = candidateKeys(namesOf(table), factsOf(table));
    const inSomeKey = new Set(keys.flat());
    for (const part of keys.flatMap((key) =>
      subsets(key).filter((set) => set.length < key.length),
    )) {
      const learned = closure(part, factsOf(table)).filter((column) => !part.includes(column));
      expect(learned.filter((column) => !inSomeKey.has(column))).toEqual([]);
    }
  });

  test("3NF and BCNF: everything that determines a column is a whole key", () => {
    // Check every set of columns, so a dependency implied by two others is not missed.
    // BCNF is 3NF without its exception for key columns, so passing this passes both.
    const columns = namesOf(table);
    for (const set of subsets(columns)) {
      const known = closure(set, factsOf(table));
      const learnsSomething = known.length > set.length;
      if (learnsSomething) expect(same(known, columns)).toBe(true);
    }
  });

  test("4NF and 5NF: splitting the table further would lose information", () => {
    const columns = namesOf(table);
    const keys = candidateKeys(columns, factsOf(table));
    if (columns.length === 1 || keys.every((key) => key.length === 1)) {
      // Date and Fagin (1992): a 3NF table whose keys are all single columns is in 5NF.
      // A table with one column cannot be split at all.
      return;
    }
    // Split the table into every set of all-but-one columns, then join the pieces again. Any
    // other way to split it is finer than this one, so it would lose at least as much. If the
    // joined rows include one that was never there, no split is safe: that is 5NF, and so 4NF.
    const pieces = columns.map((column) => without(columns, column));
    const joined = db.value(
      `SELECT count(*) FROM (
         SELECT ${columns.map((column) => `${column}s.value AS ${column}`).join(", ")}
         FROM ${columns.map((c) => `(SELECT DISTINCT ${c} AS value FROM ${table}) AS ${c}s`).join(", ")}
       ) AS joined
       WHERE ${pieces
         .map(
           (piece) =>
             `EXISTS (SELECT 1 FROM ${table} AS t WHERE ${piece.map((c) => `t.${c} = joined.${c}`).join(" AND ")})`,
         )
         .join(" AND ")}`,
    );
    expect(joined).toBeGreaterThan(Number(db.value(`SELECT count(*) FROM ${table}`)));
  });
});

test("the checks above really do reject a badly designed table", () => {
  // The desktop app stores the solver's status and a status worked out from it.
  const columns = ["run_id", "solver_status", "status"];
  const dependencies = [knows("run_id", "solver_status"), knows("solver_status", "status")];
  expect(candidateKeys(columns, dependencies)).toEqual([["run_id"]]);
  const known = closure(["solver_status"], dependencies);
  expect(known.length > 1 && !same(known, columns)).toBe(true); // Breaks 3NF and BCNF.
});
