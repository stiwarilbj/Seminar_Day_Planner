/** Loads the files in the repository's demo folder, the same way staff import their own. */

import type { PlannerDatabase } from "./database/planner-database";
import { listSeminars } from "./database/repository";
import { confirmImport } from "./ingestion/confirm";
import { previewUpload } from "./ingestion/upload";

export async function fillWithDemo(db: PlannerDatabase): Promise<void> {
  const [seminars, responses] = await Promise.all([
    import("../../demo/seminars.csv?raw"),
    import("../../demo/form_responses.csv?raw"),
  ]);
  const encode = (file: { default: string }) => new TextEncoder().encode(file.default);

  const seminarRows = await previewUpload("seminars.csv", encode(seminars), "seminar");
  db.transaction(() => confirmImport(db, seminarRows));
  const titles = listSeminars(db).map((seminar) => seminar.title);
  const students = await previewUpload("responses.csv", encode(responses), "student", titles);
  db.transaction(() => confirmImport(db, students));
}
