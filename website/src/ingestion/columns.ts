/** Works out which column holds what. Headers vary, so this accepts many spellings. */

import type { Target } from "../domain/types";

export type Field =
  | "full_name"
  | "first_name"
  | "last_name"
  | "email"
  | "grade"
  | "submitted_at"
  | "preferences"
  | `preference ${number}`
  | "title"
  | "presenter"
  | "room"
  | "capacity"
  | "periods"
  | "description";

/** Keys are lowercase with everything but letters and digits removed. */
const STUDENT_HEADERS = new Map<string, Field>([
  ["fullname", "full_name"],
  ["firstname", "first_name"],
  ["lastname", "last_name"],
  ["studentname", "full_name"],
  ["name", "full_name"],
  ["emailaddress", "email"],
  ["schoolemail", "email"],
  ["email", "email"],
  ["gradelevel", "grade"],
  ["grade", "grade"],
  ["timestamp", "submitted_at"],
  ["submittedat", "submitted_at"],
  ["submissiontime", "submitted_at"],
  ["preferences", "preferences"],
]);

const SEMINAR_HEADERS = new Map<string, Field>([
  ["name", "title"],
  ["classname", "title"],
  ["seminarname", "title"],
  ["seminar", "title"],
  ["title", "title"],
  ["teacher", "presenter"],
  ["speaker", "presenter"],
  ["presenter", "presenter"],
  ["roomnumber", "room"],
  ["location", "room"],
  ["room", "room"],
  ["cap", "capacity"],
  ["maxstudents", "capacity"],
  ["classsize", "capacity"],
  ["capacity", "capacity"],
  ["availableperiods", "periods"],
  ["offeredperiods", "periods"],
  ["periods", "periods"],
  ["description", "description"],
]);

const ORDINALS = "first|second|third|fourth|fifth|sixth|seventh|eighth".split("|");
const CHOICE_WORD = "(?:pref(?:erence)?|choice|pick)";
const CHOICE_HEADERS = [
  new RegExp(`\\b${CHOICE_WORD}\\s*(\\d{1,2})\\b`), // Choice 1, Pref_1, Choice #1
  new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)\\s+(?:\\w+\\s+)?${CHOICE_WORD}\\b`), // 1st choice
  new RegExp(`\\b(${ORDINALS.join("|")})\\s+(?:\\w+\\s+)?${CHOICE_WORD}\\b`), // First choice
];

/** A question such as "Parent email" must not be mistaken for the student's own details. */
const OTHER_PEOPLE = new Set(
  "parent guardian teacher homeroom emergency seminar advisor".split(" "),
);

/** Return 2 for headers such as "Choice 2", "2nd choice", or "Second choice". */
export function preferenceRank(header: string): number | null {
  const words = header
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  for (const pattern of CHOICE_HEADERS) {
    const value = pattern.exec(words)?.[1];
    if (value === undefined) continue;
    const ordinal = ORDINALS.indexOf(value);
    return ordinal >= 0 ? ordinal + 1 : Number(value) || null;
  }
  return null;
}

/** Match each header to a planner field. Headers that match nothing are left out. */
export function mapColumns(headers: string[], target: Target): Map<string, Field> {
  const mapping = new Map<string, Field>();
  const known = target === "student" ? STUDENT_HEADERS : SEMINAR_HEADERS;
  for (const header of headers) {
    const rank = target === "student" ? preferenceRank(header) : null;
    const field = rank
      ? (`preference ${rank}` as const)
      : known.get(header.toLowerCase().replace(/[^a-z0-9]/g, ""));
    if (field) mapping.set(header, field);
  }
  if (target === "seminar") return mapping;

  // Forms often use whole questions as headers, such as "What grade are you in?"
  const questions: [string, Field][] = [
    ["email", "email"],
    ["grade", "grade"],
    ["name", "full_name"],
  ];
  for (const [word, field] of questions) {
    const found = new Set(mapping.values());
    if (found.has(field) || (word === "name" && found.has("last_name"))) continue;
    const match = headers.find((header) => {
      const words: string[] = header.toLowerCase().match(/[a-z0-9]+/g) ?? [];
      return (
        !mapping.has(header) &&
        words.includes(word) &&
        !words.some((item) => OTHER_PEOPLE.has(item))
      );
    });
    if (match !== undefined) mapping.set(match, field);
  }
  return mapping;
}
