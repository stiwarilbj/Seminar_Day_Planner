/** Opens, upgrades, and saves the planner's database. SQL for each task is in repository.ts. */

import type { BindingSpec, Database, Sqlite3Static, SqlValue } from "@sqlite.org/sqlite-wasm";
import { PlannerError } from "../domain/types";
import initialSchema from "./migrations/001_initial.sql?raw";
import { isSqliteFile, loadSqlite, openSqliteBytes } from "./sqlite";

/** Applied in order. Never edit one that has shipped: saved planners rely on it. Add a new one. */
const MIGRATIONS = [initialSchema];

/** Marks a file as ours ("SDPL"), so another SQLite file cannot be opened by mistake. */
const APPLICATION_ID = 0x5344504c;

export type Row = Record<string, SqlValue>;

export class PlannerDatabase {
  readonly #sqlite: Sqlite3Static;
  readonly #db: Database;

  private constructor(sqlite: Sqlite3Static, db: Database) {
    this.#sqlite = sqlite;
    this.#db = db;
    db.exec("PRAGMA foreign_keys = ON; PRAGMA trusted_schema = OFF; PRAGMA temp_store = MEMORY;");
  }

  static async create(): Promise<PlannerDatabase> {
    const sqlite = await loadSqlite();
    const database = new PlannerDatabase(sqlite, new sqlite.oo1.DB(":memory:"));
    database.#db.exec(`PRAGMA application_id = ${APPLICATION_ID}`);
    database.#migrate();
    return database;
  }

  /** Reopen a database made by export(), upgrading it if an older version made it. */
  static async open(bytes: Uint8Array): Promise<PlannerDatabase> {
    if (!isSqliteFile(bytes)) throw new PlannerError("This is not a Seminar Day Planner file.");
    const sqlite = await loadSqlite();
    const database = new PlannerDatabase(sqlite, openSqliteBytes(sqlite, bytes));
    try {
      if (database.value("PRAGMA application_id") !== APPLICATION_ID) {
        throw new PlannerError("This is not a Seminar Day Planner file.");
      }
      if (database.value("PRAGMA integrity_check") !== "ok") {
        throw new PlannerError("This planner file is damaged.");
      }
      database.#migrate();
      if (database.rows("PRAGMA foreign_key_check").length > 0) {
        throw new PlannerError("This planner file is damaged.");
      }
      return database;
    } catch (error) {
      database.close();
      if (error instanceof PlannerError) throw error;
      throw new PlannerError("This planner file is damaged.");
    }
  }

  #migrate(): void {
    const version = Number(this.value("PRAGMA user_version"));
    if (version > MIGRATIONS.length) {
      throw new PlannerError("A newer version of this site made this file. Reload and try again.");
    }
    for (const [index, sql] of MIGRATIONS.entries()) {
      if (index < version) continue;
      this.transaction(() => {
        this.#db.exec(sql);
        this.#db.exec(`PRAGMA user_version = ${index + 1}`);
      });
    }
  }

  /** Run every change or none of them. */
  transaction<T>(work: () => T): T {
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.#db.exec("COMMIT");
      return result;
    } catch (error) {
      this.#db.exec("ROLLBACK");
      throw error;
    }
  }

  run(sql: string, bind?: BindingSpec): void {
    this.#db.exec(bind === undefined ? { sql } : { sql, bind });
  }

  /** Run one statement many times without parsing it again. */
  runMany(sql: string, rows: Iterable<BindingSpec>): void {
    const statement = this.#db.prepare(sql);
    try {
      for (const bind of rows) statement.bind(bind).stepReset();
    } finally {
      statement.finalize();
    }
  }

  rows(sql: string, bind?: BindingSpec): Row[] {
    return this.#db.selectObjects(sql, bind);
  }

  value(sql: string, bind?: BindingSpec): SqlValue | undefined {
    return this.#db.selectValue(sql, bind);
  }

  /** The id given to the row that was just added. */
  lastId(): number {
    return Number(this.value("SELECT last_insert_rowid()"));
  }

  export(): Uint8Array {
    if (!this.#db.pointer) throw new Error("The database is closed.");
    return this.#sqlite.capi.sqlite3_js_db_export(this.#db.pointer);
  }

  close(): void {
    this.#db.close();
  }
}
