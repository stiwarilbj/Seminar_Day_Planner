/** Checks shared by imports, the student form, and the seminar editor. */

import { DEMO_PASSWORD, GRADES, MIN_PASSWORD_LENGTH, PERIODS } from "./rules";
import { fold } from "./text";
import type { PlannerDetails, SeminarInput, StudentInput } from "./types";

/** Values that have not been checked yet, so anything can be missing or the wrong type. */
export type Draft<T> = { [K in keyof T]?: unknown };
export type Checked<T> = { value: T; errors: [] } | { value: null; errors: string[] };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function checkText(
  errors: string[],
  label: string,
  value: unknown,
  minimum: number,
  maximum: number,
): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (text === "" && minimum > 0) {
    errors.push(`${label} is missing.`);
  } else if ([...text].length < minimum || [...text].length > maximum) {
    errors.push(`${label} must be ${minimum} to ${maximum} characters.`);
  }
  return text;
}

function checkWholeNumber(value: unknown): number | null {
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof number === "number" && Number.isInteger(number) ? number : null;
}

export function isEmail(value: string): boolean {
  return EMAIL.test(value);
}

export function checkStudent(draft: Draft<StudentInput>): Checked<StudentInput> {
  const errors: string[] = [];
  const fullName = checkText(errors, "Full name", draft.fullName, 2, 120);

  const email = checkText(errors, "Email", draft.email, 5, 254).toLowerCase();
  if (email.length >= 5 && !isEmail(email)) errors.push("Enter a valid email address.");

  const grade = checkWholeNumber(draft.grade);
  if (draft.grade === undefined || draft.grade === null || draft.grade === "") {
    errors.push("Grade is missing.");
  } else if (grade === null || !(GRADES as readonly number[]).includes(grade)) {
    errors.push("Grade must be 9, 10, 11, or 12.");
  }

  const choices = Array.isArray(draft.preferences) ? draft.preferences : [];
  const preferences = choices.map((choice) => String(choice).trim()).filter(Boolean);
  if (preferences.length === 0) errors.push("No seminar choices were found.");
  if (preferences.length > 12) errors.push("Rank 12 seminars at most.");
  if (new Set(preferences.map(fold)).size !== preferences.length) {
    errors.push("Choose each seminar only once.");
  }

  const submittedAt = String(draft.submittedAt ?? new Date().toISOString());
  if (errors.length > 0 || grade === null) return { value: null, errors };
  return { value: { fullName, email, grade, preferences, submittedAt }, errors: [] };
}

export function checkSeminar(draft: Draft<SeminarInput>): Checked<SeminarInput> {
  const errors: string[] = [];
  const title = checkText(errors, "Title", draft.title, 2, 160);
  const presenter = checkText(errors, "Presenter", draft.presenter, 2, 120);
  const room = checkText(errors, "Room", draft.room, 1, 80);
  const description = checkText(errors, "Description", draft.description, 0, 1000);

  const capacity = checkWholeNumber(draft.capacity);
  if (draft.capacity === undefined || draft.capacity === null || draft.capacity === "") {
    errors.push("Capacity is missing.");
  } else if (capacity === null || capacity < 1 || capacity > 500) {
    errors.push("Capacity must be a whole number from 1 to 500.");
  }

  const offered = Array.isArray(draft.periods) ? draft.periods.map(checkWholeNumber) : [];
  const periods = [...new Set(offered.filter((period) => period !== null))].sort((a, b) => a - b);
  if (offered.length === 0) {
    errors.push("Choose at least one period.");
  } else if (
    offered.includes(null) ||
    periods.some((period) => !(PERIODS as readonly number[]).includes(period))
  ) {
    errors.push(`Periods must be between 1 and ${PERIODS.length}.`);
  }

  if (errors.length > 0 || capacity === null) return { value: null, errors };
  return { value: { title, presenter, room, capacity, periods, description }, errors: [] };
}

export function checkPlannerDetails(draft: Draft<PlannerDetails>): Checked<PlannerDetails> {
  const errors: string[] = [];
  const schoolName = checkText(errors, "School name", draft.schoolName, 1, 160);
  const eventName = checkText(errors, "Event name", draft.eventName, 1, 120);
  const responsesClose = checkText(errors, "Closing time", draft.responsesClose, 0, 120);
  const emailDomain = checkText(errors, "Email domain", draft.emailDomain, 0, 253)
    .toLowerCase()
    .replace(/^@/, "");
  if (emailDomain && !isEmail(`name@${emailDomain}`)) {
    errors.push("Enter the email domain like doversherborn.org.");
  }
  if (errors.length > 0) return { value: null, errors };
  return { value: { schoolName, eventName, emailDomain, responsesClose }, errors: [] };
}

/** Returns what is wrong with a new password, or null when it can be used. */
export function checkNewPassword(password: string): string | null {
  if ([...password].length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`;
  }
  if (fold(password) === DEMO_PASSWORD) {
    return "That is the public demo password. Choose another one.";
  }
  return null;
}
