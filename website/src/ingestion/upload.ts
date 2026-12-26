/** Chooses how to read an uploaded file from its extension. */

import { MAX_FILE_BYTES } from "../domain/rules";
import { PlannerError, type Target } from "../domain/types";
import { listArchive, readArchive } from "./archive";
import { readDelimited } from "./csv";
import { type ImportPreview, previewRecords } from "./preview";
import type { FileRecord } from "./records";
import { readSqliteFile } from "./sqlite-file";
import { readWorkbook } from "./workbook";

/** Read the .csv.zip that Google Forms downloads. */
function readZip(bytes: Uint8Array): FileRecord[] {
  const names = listArchive(bytes).filter(
    (name) => name.toLowerCase().endsWith(".csv") && !name.startsWith("__MACOSX/"),
  );
  const [name] = names;
  if (name === undefined || names.length > 1) {
    throw new PlannerError(`The ZIP must contain exactly one CSV file. Found ${names.length}.`);
  }
  return readDelimited(readArchive(bytes, [name]).get(name) ?? new Uint8Array());
}

function readJson(bytes: Uint8Array, target: Target): FileRecord[] {
  let content: unknown;
  try {
    content = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new PlannerError("This JSON file could not be read. Check it for typing mistakes.");
  }
  if (isObject(content)) {
    content = Object.hasOwn(content, `${target}s`) ? content[`${target}s`] : (content.rows ?? []);
  }
  if (!Array.isArray(content) || !content.every(isObject)) {
    throw new PlannerError("JSON must contain a list of student or seminar objects.");
  }
  return content.map((item) => new Map(Object.entries(item)));
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `titles` are the seminars student choices are matched to. */
export async function previewUpload(
  filename: string,
  bytes: Uint8Array,
  target: Target,
  titles: string[] = [],
): Promise<ImportPreview> {
  if (bytes.length > MAX_FILE_BYTES) {
    throw new PlannerError("That file is too large. The limit is 10 MB.");
  }
  const extension = /\.[^.]+$/.exec(filename.toLowerCase())?.[0] ?? "";
  // The first data row of a spreadsheet is row 2. JSON and SQLite rows count from 1.
  switch (extension) {
    case ".csv":
    case ".tsv":
    case ".txt":
      return previewRecords(readDelimited(bytes), target, titles, 2);
    case ".zip":
      return previewRecords(readZip(bytes), target, titles, 2);
    case ".xlsx":
    case ".xlsm":
      return previewRecords(readWorkbook(bytes), target, titles, 2);
    case ".json":
      return previewRecords(readJson(bytes, target), target, titles, 1);
    case ".db":
    case ".sqlite":
    case ".sqlite3":
      return previewRecords(await readSqliteFile(bytes, target), target, titles, 1);
    default:
      throw new PlannerError("Use a CSV, ZIP, Excel, JSON, or SQLite file.");
  }
}
