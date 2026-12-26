/** Shapes shared by every part of the planner. */

export type Target = "student" | "seminar";

export interface StudentInput {
  fullName: string;
  email: string;
  grade: number;
  /** Seminar titles, best choice first. */
  preferences: string[];
  /** ISO 8601, UTC. */
  submittedAt: string;
}

export interface SeminarInput {
  title: string;
  presenter: string;
  room: string;
  capacity: number;
  periods: number[];
  description: string;
}

export interface Seminar extends SeminarInput {
  id: number;
}

export interface PlannerDetails {
  schoolName: string;
  eventName: string;
  /** Empty when any email address is allowed on the student form. */
  emailDomain: string;
  /** Free text such as "Friday at 3:00 PM". Empty when not shown. */
  responsesClose: string;
}

export interface SchedulingRules {
  /** null uses each seminar's own capacity. */
  maximumSeminarSize: number | null;
  prioritizeSeniors: boolean;
  prioritizeEarlierSubmissions: boolean;
}

export interface Session {
  seminarId: number;
  title: string;
  presenter: string;
  room: string;
  period: number;
  capacity: number;
}

/** What the solver sees. It never receives a name or an email address. */
export interface SchedulingStudent {
  id: number;
  grade: number;
  /** Seminar ids, best choice first. */
  preferences: number[];
}

export interface SchedulingProblem {
  /** Ordered by submission time, earliest first. */
  students: SchedulingStudent[];
  sessions: Session[];
}

export type SolverOutcome = "optimal" | "feasible" | "infeasible" | "unknown";

export interface SeminarAssignment {
  studentId: number;
  period: number;
  seminarId: number;
}

export interface LunchAssignment {
  studentId: number;
  period: number;
}

export interface Solution {
  isOptimal: boolean;
  seminars: SeminarAssignment[];
  lunches: LunchAssignment[];
}

export interface ScheduleRun {
  id: number;
  createdAt: string;
  isOptimal: boolean;
  rules: SchedulingRules;
}

export interface Satisfaction {
  studentsTotal: number;
  firstChoice: number;
  secondChoice: number;
  thirdChoice: number;
  fourthOrLower: number;
  unranked: number;
  lunchPeriod2: number;
  lunchPeriod3: number;
}

/** A problem the person using the planner can fix. The message is shown to them as it is. */
export class PlannerError extends Error {
  override name = "PlannerError";
}
