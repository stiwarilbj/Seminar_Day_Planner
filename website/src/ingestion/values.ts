/** Turns the many ways people write a grade, a time, or a list of periods into one form. */

import { PERIODS } from "../domain/rules";
import { fold } from "../domain/text";

const GRADE_WORDS = new Map([
  ["freshman", 9],
  ["sophomore", 10],
  ["junior", 11],
  ["senior", 12],
]);

/** Read 12, "12th grade", "Grade 12", or "Senior". Anything else is left for review. */
export function parseGrade(value: unknown): unknown {
  const text = fold(String(value));
  const match = /\b(9|10|11|12)(?:\.0+)?(?:th)?\b/.exec(text);
  if (match) return Number(match[1]);
  for (const [word, grade] of GRADE_WORDS) if (text.includes(word)) return grade;
  return value;
}

/** Read "1,2,3,4", "2-4", "2 to 4", or "all". */
export function parsePeriods(value: unknown): number[] {
  if (Array.isArray(value)) return value.map(Number);
  let text = fold(String(value));
  if (text.trim() === "all") return [...PERIODS];
  text = text.replace(/\b(\d)\s*(?:-|–|to|through)\s*(\d)\b/g, (_, first, last) => {
    const range: number[] = [];
    for (let period = Number(first); period <= Number(last); period++) range.push(period);
    return range.join(",");
  });
  return (text.match(/\d+/g) ?? []).map(Number);
}

/** Read "18" or "18.0". Anything else is left for review. */
export function parseCapacity(value: unknown): unknown {
  const number = String(value).trim() === "" ? Number.NaN : Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : value;
}

const ZONE_HOURS: Record<string, number> = {
  EST: -5,
  EDT: -4,
  CST: -6,
  CDT: -5,
  MST: -7,
  MDT: -6,
  PST: -8,
  PDT: -7,
  GMT: 0,
  UTC: 0,
  Z: 0,
};
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

const TIME =
  /^(?:[T\s,]+(?:at\s+)?(?<hour>\d{1,2})(?::(?<minute>\d{2}))?(?::(?<second>\d{2})(?:\.\d+)?)?\s*(?<half>[ap]\.?m\.?)?)?/i;
const ZONE =
  /^\s*(?<name>[A-Z]{1,3})?(?:(?<sign>[+-])(?<hours>\d{1,2})(?::?(?<minutes>\d{2}))?)?$/i;

function parseDate(
  text: string,
): { year: number; month: number; day: number; rest: string } | null {
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(text);
  if (match) {
    const [year, month, day] = match.slice(1).map(Number) as [number, number, number];
    return { year, month, day, rest: text.slice(match[0].length) };
  }
  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(text);
  if (match) {
    let [month, day, year] = match.slice(1).map(Number) as [number, number, number];
    if (month > 12) [month, day] = [day, month]; // 25/12/2026
    if (year < 100) year += 2000;
    return { year, month, day, rest: text.slice(match[0].length) };
  }
  match = /^(?:[a-z]+,\s*)?([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i.exec(text);
  if (match) {
    const month = MONTHS.indexOf(fold(match[1] ?? "")) + 1;
    return {
      year: Number(match[3]),
      month,
      day: Number(match[2]),
      rest: text.slice(match[0].length),
    };
  }
  return null;
}

/**
 * Read a timestamp, including the "AM EDT" and "AM GMT-5" endings Google Forms writes.
 * A time without a zone is read as UTC. Returns null when the text is not a time.
 */
export function parseTimestamp(value: unknown): string | null {
  const text = String(value).trim();
  const date = parseDate(text);
  if (!date) return null;

  const time = TIME.exec(date.rest);
  const { hour = "0", minute = "0", second = "0", half } = time?.groups ?? {};
  let hours = Number(hour);
  if (half) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (/^p/i.test(half) ? 12 : 0);
  }

  const zone = ZONE.exec(date.rest.slice(time?.[0].length ?? 0));
  if (!zone) return null;
  const { name, sign, hours: offsetHours, minutes: offsetMinutes = "0" } = zone.groups ?? {};
  const named = name === undefined ? 0 : ZONE_HOURS[name.toUpperCase()];
  if (named === undefined) return null;
  const offset = sign
    ? (sign === "-" ? -1 : 1) * (Number(offsetHours) * 60 + Number(offsetMinutes))
    : named * 60;

  const { year, month, day } = date;
  if (hours > 23 || Number(minute) > 59 || Number(second) > 59) return null;
  const local = new Date(Date.UTC(year, month - 1, day, hours, Number(minute), Number(second)));
  // Date.UTC rolls 31 February into March, so check that the date it made is the one asked for.
  if (local.getUTCMonth() !== month - 1 || local.getUTCDate() !== day) return null;
  return new Date(local.getTime() - offset * 60_000).toISOString().replace(".000Z", "Z");
}
