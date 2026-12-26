/** Saves a reviewed import. Every row is saved, or none are. */

import type { PlannerDatabase } from "../database/planner-database";
import { saveSeminar, saveStudent } from "../database/repository";
import { PlannerError } from "../domain/types";
import type { ImportPreview } from "./preview";

/** Call this inside a transaction. Returns the number of rows saved. */
export function confirmImport(db: PlannerDatabase, preview: ImportPreview): number {
  if (preview.errorCount > 0) {
    throw new PlannerError("Fix every error before confirming this import.");
  }
  if (preview.target === "student") {
    for (const { value } of preview.rows) if (value) saveStudent(db, value);
  } else {
    for (const { value } of preview.rows) if (value) saveSeminar(db, value);
  }
  return preview.readyCount;
}
