/** Loads SQLite, compiled to WebAssembly. It runs inside this page and never uses the network. */

import initSqlite, { type Database, type Sqlite3Static } from "@sqlite.org/sqlite-wasm";

let loading: Promise<Sqlite3Static> | undefined;

export function loadSqlite(): Promise<Sqlite3Static> {
  loading ??= initSqlite().catch((error: unknown) => {
    loading = undefined; // Let the next attempt try again.
    throw error;
  });
  return loading;
}

const SQLITE_HEADER = "SQLite format 3\0";

export function isSqliteFile(bytes: Uint8Array): boolean {
  return new TextDecoder("latin1").decode(bytes.subarray(0, 16)) === SQLITE_HEADER;
}

/** Open a database file that is already in memory. The caller must close the result. */
export function openSqliteBytes(sqlite: Sqlite3Static, bytes: Uint8Array): Database {
  const copy = bytes.slice();
  // Bytes 18 and 19 mark a file that keeps recent changes in a separate "-wal" file. There is
  // no such file in memory, so mark the copy as an ordinary database or SQLite refuses to open it.
  copy.fill(1, 18, 20);

  const db = new sqlite.oo1.DB(":memory:");
  try {
    if (!db.pointer) throw new Error("SQLite could not open a database.");
    const { capi, wasm } = sqlite;
    const data = wasm.allocFromTypedArray(copy);
    const flags = capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE;
    db.checkRc(capi.sqlite3_deserialize(db.pointer, "main", data, copy.length, copy.length, flags));
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
