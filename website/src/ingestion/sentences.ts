/** Reads pasted lines such as "Maya Anderson, grade 12, maya@school.org, wants Robotics Lab". */

import type { Target } from "../domain/types";
import type { Field } from "./columns";
import {
  type ImportPreview,
  makePreview,
  readSeminar,
  readStudent,
  type SeminarRow,
  type StudentRow,
} from "./preview";

const STUDENT_LINE =
  /^(?<name>[^,]+),\s*grade\s+(?<grade>9|10|11|12)(?:,\s*(?<email>[^,\s]+@[^,\s]+))?\s*,?\s*(?:wants|prefers)\s+(?<preferences>.+)$/i;
const SEMINAR_LINE =
  /^(?<title>.+?)\s+with\s+(?<presenter>.+?)\s+in\s+(?<room>.+?),\s*capacity\s+(?<capacity>\d+),\s*periods?\s+(?<periods>.+)$/i;

const STUDENT_PHRASES = new Map<string, Field>([
  ["name phrase", "full_name"],
  ["grade phrase", "grade"],
  ["email phrase", "email"],
  ["wants phrase", "preferences"],
]);
const SEMINAR_PHRASES = new Map<string, Field>([
  ["title phrase", "title"],
  ["with phrase", "presenter"],
  ["in phrase", "room"],
  ["capacity phrase", "capacity"],
  ["periods phrase", "periods"],
]);

const NOT_UNDERSTOOD = "Could not understand this line. Check it against the example.";

function parseLines<T extends StudentRow | SeminarRow>(
  text: string,
  pattern: RegExp,
  read: (groups: Record<string, string | undefined>, rowNumber: number) => T,
): T[] {
  return text.split(/\r\n|\n|\r/).flatMap((line, index) => {
    if (line.trim() === "") return [];
    const rowNumber = index + 1;
    const groups = pattern.exec(line.trim())?.groups;
    if (groups) return [read(groups, rowNumber)];
    const failed = {
      rowNumber,
      status: "error",
      messages: [NOT_UNDERSTOOD],
      draft: {},
      value: null,
    };
    return [failed as unknown as T];
  });
}

export function previewText(text: string, target: Target, titles: string[] = []): ImportPreview {
  if (target === "seminar") {
    const rows = parseLines(text, SEMINAR_LINE, (groups, rowNumber) =>
      readSeminar(new Map(Object.entries(groups)), rowNumber),
    );
    return makePreview(target, rows, SEMINAR_PHRASES);
  }
  const rows = parseLines(text, STUDENT_LINE, (groups, rowNumber) => {
    const preferences = (groups.preferences ?? "").split(/\s*(?:>|,|\bthen\b)\s*/).filter(Boolean);
    return readStudent(new Map(Object.entries({ ...groups, preferences })), rowNumber, titles);
  });
  return makePreview(target, rows, STUDENT_PHRASES);
}
