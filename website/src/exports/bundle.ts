/** Builds the schedule ZIP: a PDF per student, attendance lists, spreadsheets, and a summary. */

import { strToU8, zipSync } from "fflate";
import type { PlannerDatabase } from "../database/planner-database";
import {
  type Activity,
  getPlannerDetails,
  getSatisfaction,
  listActivities,
} from "../database/repository";
import {
  LUNCH_PERIODS,
  PERIODS,
  PREFERENCE_WEIGHTS,
  RANDOM_SEED,
  SEMINARS_PER_STUDENT,
  SOLVER_TIME_LIMIT_SECONDS,
} from "../domain/rules";
import { groupBy } from "../domain/text";
import type { PlannerDetails, ScheduleRun } from "../domain/types";
import { type Table, writeCsv } from "./csv";
import { type Color, PdfDocument, type TextStyle, textWidth } from "./pdf";
import { writeWorkbook } from "./workbook";

export interface ExportBundle {
  filename: string;
  archive: Uint8Array;
  studentCount: number;
  attendanceCount: number;
}

type SeminarActivity = Activity & { seminar: NonNullable<Activity["seminar"]> };

const BLUE: Color = [8, 100, 232];
const NAVY: Color = [13, 33, 79];
const GRAY: Color = [74, 96, 128];
const PALE: Color = [241, 247, 255];
const MARGIN = 10;
const CONTENT_WIDTH = 190;
const PADDING = 1;
const LAST_LINE = 279;

export function safeFilename(value: string): string {
  const safe = value
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+|[._]+$/g, "");
  return safe.slice(0, 100) || "schedule";
}

function wrap(text: string, style: TextStyle, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (line && textWidth(longer, style) > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  return [...lines, line];
}

/** Start a page with the blue band, title, and subtitle. Returns where the content begins. */
function startPdf(title: string, subtitle: string): { pdf: PdfDocument; top: number } {
  const pdf = new PdfDocument();
  const small: TextStyle = { size: 10, color: GRAY };
  const width = CONTENT_WIDTH - PADDING * 2;
  pdf.box(0, 0, 210, 10, BLUE);
  pdf.text(title, MARGIN + PADDING, 27, { size: 18, bold: true, color: NAVY }, width);
  let top = 30;
  for (const line of wrap(subtitle, small, width)) {
    pdf.text(line, MARGIN + PADDING, top + 4, small, width);
    top += 6;
  }
  return { pdf, top: top + 4 };
}

function studentPdf(activities: Activity[], details: PlannerDetails): Uint8Array {
  const { student, grade } = activities[0] as Activity;
  const { pdf, top } = startPdf(
    `Schedule for ${student}`,
    `${details.schoolName} | ${details.eventName} | Grade ${grade}`,
  );
  const heading: TextStyle = { size: 11, bold: true, color: NAVY };
  const left = MARGIN + PADDING;
  const indent = left + 28;
  const width = MARGIN + CONTENT_WIDTH - PADDING - indent;
  for (const [index, { period, seminar }] of activities.entries()) {
    const y = top + index * 18;
    pdf.box(MARGIN, y, CONTENT_WIDTH, 10, PALE);
    pdf.text(`Period ${period}`, left, y + 6.3, heading);
    pdf.text(seminar?.title ?? "Lunch", indent, y + 6.3, heading, width);
    const detail = seminar ? `${seminar.presenter} | ${seminar.room}` : "Balanced lunch group";
    pdf.text(detail, indent, y + 14, { size: 9, color: GRAY }, width);
  }
  return pdf.toBytes();
}

function attendancePdf(activities: SeminarActivity[]): Uint8Array {
  const { period, seminar } = activities[0] as SeminarActivity;
  const { pdf, top } = startPdf(
    `${seminar.title} attendance`,
    `Period ${period} | ${seminar.presenter} | ${seminar.room} | ` +
      `${activities.length}/${seminar.capacity} students`,
  );
  const style: TextStyle = { size: 10, color: GRAY };
  let y = top;
  for (const [index, { student, grade }] of activities.entries()) {
    if (y + 7 > LAST_LINE) {
      pdf.addPage();
      y = MARGIN;
    }
    const number = `${index + 1}.`;
    pdf.text(number, MARGIN + 8 - textWidth(number, style), y + 4.6, style);
    pdf.text(`${student}  (Grade ${grade})`, MARGIN + 11, y + 4.6, style, CONTENT_WIDTH - 12);
    y += 7;
  }
  return pdf.toBytes();
}

function masterTable(students: Activity[][]): Table {
  return {
    columns: ["student_id", "student", "email", "grade", ...PERIODS.map((n) => `period_${n}`)],
    rows: students.map((activities) => {
      const { studentId, student, email, grade } = activities[0] as Activity;
      const titles = PERIODS.map((period) => {
        const activity = activities.find((item) => item.period === period);
        return activity ? (activity.seminar?.title ?? "Lunch") : null;
      });
      return [studentId, student, email, grade, ...titles];
    }),
  };
}

function auditTable(activities: Activity[]): Table {
  return {
    columns: [
      "student_id",
      "student",
      "email",
      "grade",
      "period",
      "activity",
      "presenter",
      "room",
      "preference_rank",
    ],
    rows: activities.map(({ studentId, student, email, grade, period, seminar }) => [
      studentId,
      student,
      email,
      grade,
      period,
      seminar?.title ?? "Lunch",
      seminar?.presenter ?? "",
      seminar?.room ?? "",
      seminar?.rank ?? null,
    ]),
  };
}

/** The same shape as the Python app's schedule_summary.json. */
function summary(db: PlannerDatabase, run: ScheduleRun, activities: Activity[]) {
  const counts = getSatisfaction(db, run.id);
  return {
    run_id: run.id,
    status: run.isOptimal ? "optimal" : "feasible",
    solver_status: run.isOptimal ? "OPTIMAL" : "FEASIBLE",
    student_count: counts.studentsTotal,
    assignment_count: activities.length,
    satisfaction: {
      students_total: counts.studentsTotal,
      students_with_ranked: counts.studentsTotal - counts.unranked,
      students_with_top_two: counts.firstChoice + counts.secondChoice,
      first_choice: counts.firstChoice,
      second_choice: counts.secondChoice,
      third_choice: counts.thirdChoice,
      fourth_or_lower: counts.fourthOrLower,
      unranked: counts.unranked,
      lunch_block_2: counts.lunchPeriod2,
      lunch_block_3: counts.lunchPeriod3,
    },
    configuration: {
      required_seminars: SEMINARS_PER_STUDENT,
      lunch_blocks: LUNCH_PERIODS,
      preference_weights: PREFERENCE_WEIGHTS,
      maximum_seminar_size: run.rules.maximumSeminarSize,
      prioritize_seniors: run.rules.prioritizeSeniors,
      prioritize_earlier_submissions: run.rules.prioritizeEarlierSubmissions,
      balance_lunch: true,
      random_seed: RANDOM_SEED,
      time_limit_seconds: SOLVER_TIME_LIMIT_SECONDS,
    },
  };
}

export function buildExport(db: PlannerDatabase, run: ScheduleRun): ExportBundle {
  const details = getPlannerDetails(db);
  const activities = listActivities(db, run.id);
  const files: Record<string, Uint8Array> = {};

  const students = [...groupBy(activities, (item) => item.studentId).values()];
  for (const items of students) {
    const { studentId, student } = items[0] as Activity;
    const name = `${String(studentId).padStart(4, "0")}_${safeFilename(student)}.pdf`;
    files[`student_schedules/${name}`] = studentPdf(items, details);
  }

  const attending = activities.filter((item): item is SeminarActivity => item.seminar !== null);
  const sessions = [...groupBy(attending, (item) => `${item.period} ${item.seminar.id}`).values()];
  // Compared in lowercase, because Windows and macOS ignore capital letters in file names.
  const usedPaths = new Set<string>();
  for (const items of sessions) {
    const { period, seminar } = items[0] as SeminarActivity;
    let path = `attendance/period_${period}/${safeFilename(seminar.title)}`;
    while (usedPaths.has(path.toLowerCase())) path += `_${seminar.id}`;
    usedPaths.add(path.toLowerCase());
    files[`${path}.pdf`] = attendancePdf(items);
  }

  const master = masterTable(students);
  const audit = auditTable(activities);
  files["master_schedule.csv"] = strToU8(writeCsv(master));
  files["assignment_audit.csv"] = strToU8(writeCsv(audit));
  files["seminar_day_schedule.xlsx"] = writeWorkbook([
    { name: "Student schedules", ...master },
    { name: "Assignment audit", ...audit },
  ]);
  files["schedule_summary.json"] = strToU8(JSON.stringify(summary(db, run, activities), null, 2));

  return {
    filename: `seminar-day-schedule-run-${run.id}.zip`,
    archive: zipSync(files),
    studentCount: students.length,
    attendanceCount: sessions.length,
  };
}
