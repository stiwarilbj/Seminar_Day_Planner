/** Reads a table from an uploaded SQLite file. The file is opened in memory and closed again. */

import { isSqliteFile, loadSqlite, openSqliteBytes } from "../database/sqlite";
import { PlannerError, type Target } from "../domain/types";
import type { FileRecord } from "./records";

export async function readSqliteFile(bytes: Uint8Array, target: Target): Promise<FileRecord[]> {
  if (!isSqliteFile(bytes)) throw new PlannerError("This SQLite file could not be opened.");
  const sqlite = await loadSqlite();
  const db = openSqliteBytes(sqlite, bytes);
  try {
    db.exec("PRAGMA trusted_schema = OFF; PRAGMA query_only = ON;");
    const tables = db
      .selectValues(
        `SELECT name FROM sqlite_schema
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
      )
      .map(String);
    const selected = tables.find((name) => name.toLowerCase() === `${target}s`) ?? tables[0];
    if (selected === undefined) {
      throw new PlannerError("The SQLite file has no readable tables.");
    }
    const quoted = `"${selected.replaceAll('"', '""')}"`;
    return db.selectObjects(`SELECT * FROM ${quoted}`).map((row) => new Map(Object.entries(row)));
  } catch (error) {
    if (error instanceof PlannerError) throw error;
    throw new PlannerError("This SQLite file could not be read.");
  } finally {
    db.close();
  }
}
