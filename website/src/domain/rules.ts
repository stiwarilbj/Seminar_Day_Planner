/** The fixed rules of a Seminar Day. The Python app uses the same values. */

export const PERIODS = [1, 2, 3, 4] as const;
export const LUNCH_PERIODS = [2, 3] as const;
export const SEMINARS_PER_STUDENT = 3;
/** Choices asked for on the built-in student form. */
export const FORM_CHOICES = 6;
export const GRADES = [9, 10, 11, 12] as const;
/** Points for receiving a 1st, 2nd, 3rd... choice. Lower choices are worth 1. */
export const PREFERENCE_WEIGHTS = [100, 60, 35, 20, 10, 5] as const;
export const SOLVER_TIME_LIMIT_SECONDS = 45;
export const RANDOM_SEED = 42;

export const MAX_FILE_BYTES = 10_000_000;

export const DEFAULT_SCHOOL = "Dover-Sherborn High School";
export const DEFAULT_EVENT = "Seminar Day";
/** Published in the docs, so it is only accepted for the demo. */
export const DEMO_PASSWORD = "seminar-day";
export const MIN_PASSWORD_LENGTH = 10;

export const isLunchPeriod = (period: number): boolean =>
  (LUNCH_PERIODS as readonly number[]).includes(period);
