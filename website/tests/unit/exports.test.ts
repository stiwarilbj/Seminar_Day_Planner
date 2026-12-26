import { strFromU8, unzipSync } from "fflate";
import { expect, test } from "vitest";
import {
  getLatestRun,
  saveSchedule,
  saveSeminar,
  saveStudent,
} from "../../src/database/repository";
import type { ScheduleRun } from "../../src/domain/types";
import { buildExport } from "../../src/exports/bundle";
import { writeCsv } from "../../src/exports/csv";
import { PdfDocument } from "../../src/exports/pdf";
import { writeWorkbook } from "../../src/exports/workbook";
import { readWorkbook } from "../../src/ingestion/workbook";
import { seminar, smallPlanner, smallSolution, smallStudent } from "../helpers";

const rules = {
  maximumSeminarSize: null,
  prioritizeSeniors: false,
  prioritizeEarlierSubmissions: false,
};

async function exportSmall(change?: (db: Awaited<ReturnType<typeof smallPlanner>>) => void) {
  const db = await smallPlanner();
  change?.(db);
  saveSchedule(db, smallSolution(), rules);
  const bundle = buildExport(db, getLatestRun(db) as ScheduleRun);
  return { bundle, files: unzipSync(bundle.archive) };
}

test("the ZIP holds everything the Python app's does", async () => {
  const { bundle, files } = await exportSmall();
  expect(bundle).toMatchObject({
    filename: "seminar-day-schedule-run-1.zip",
    studentCount: 8,
    attendanceCount: 16,
  });
  const names = Object.keys(files);
  expect(names).toContain("student_schedules/0001_Student_0.pdf");
  expect(names).toContain("attendance/period_1/Robotics_Lab.pdf");
  expect(names.filter((name) => name.endsWith(".pdf"))).toHaveLength(24);

  const read = (name: string) => strFromU8(files[name] as Uint8Array);
  expect(read("master_schedule.csv").split("\n").slice(0, 2)).toEqual([
    "student_id,student,email,grade,period_1,period_2,period_3,period_4",
    "1,Student 0,student0@example.test,9,Robotics Lab,Lunch,Film Scoring,Climate Science",
  ]);
  expect(read("assignment_audit.csv").split("\n")[1]).toBe(
    "1,Student 0,student0@example.test,9,1,Robotics Lab,Presenter 0,Room 0,1",
  );
  expect(JSON.parse(read("schedule_summary.json"))).toMatchObject({
    solver_status: "OPTIMAL",
    student_count: 8,
    assignment_count: 32,
    satisfaction: { first_choice: 8, unranked: 0 },
  });
});

test("two seminars with similar titles keep separate attendance lists", async () => {
  const { files } = await exportSmall((db) => {
    saveSeminar(db, seminar({ title: "Robotics/Lab", presenter: "Ms. P", room: "R" }), 2);
  });
  const lists = Object.keys(files).filter((name) => name.startsWith("attendance/period_1/"));
  expect(lists).toHaveLength(4);
  expect(lists).toContain("attendance/period_1/Robotics_Lab_2.pdf");
});

// The spare name for one seminar can be the usual name of another. Try it in both orders.
test.each([
  [2, 3],
  [3, 2],
])("no attendance list replaces another: seminars %i and %i", async (id, otherId) => {
  const { bundle, files } = await exportSmall((db) => {
    saveSeminar(db, seminar({ title: "robotics/lab", presenter: "Ms. P", room: "R" }), id);
    const title = `Robotics Lab ${id}`;
    saveSeminar(db, seminar({ title, presenter: "Ms. Q", room: "Q" }), otherId);
  });
  // Windows and macOS treat names that differ only in capital letters as the same file.
  const lists = Object.keys(files).filter((name) => name.startsWith("attendance/"));
  expect(new Set(lists.map((name) => name.toLowerCase())).size).toBe(bundle.attendanceCount);
});

test("a formula typed as a name is exported as plain text", async () => {
  const name = '=HYPERLINK("https://example.test","Click")';
  const { files } = await exportSmall((db) => {
    saveStudent(db, { ...smallStudent(0), fullName: name });
  });
  const csv = strFromU8(files["master_schedule.csv"] as Uint8Array);
  expect(csv).toContain(`"'=HYPERLINK(""https://example.test"",""Click"")"`);
  const sheet = unzipSync(files["seminar_day_schedule.xlsx"] as Uint8Array);
  const xml = strFromU8(sheet["xl/worksheets/sheet1.xml"] as Uint8Array);
  expect(xml).toContain("=HYPERLINK(&quot;https://example.test&quot;");
  expect(xml).not.toContain("<f>");
});

test("spreadsheets keep their text exactly", () => {
  const text = 'Zoë <b>&"Łukasz"</b>\u0000';
  const file = writeWorkbook([{ name: "A & B", columns: ["Name", "Grade"], rows: [[text, 9]] }]);
  const [row] = readWorkbook(file);
  expect(row?.get("Name")).toBe('Zoë <b>&"Łukasz"</b>');
  expect(row?.get("Grade")).toBe("9");
  expect(writeCsv({ columns: ["a"], rows: [["x,y"], ['"'], ["-1"], [-1], [null]] })).toBe(
    'a\n"x,y"\n""""\n\'-1\n-1\n\n',
  );
});

test("text in a PDF cannot break out into PDF commands", () => {
  const pdf = new PdfDocument();
  pdf.text("a) Tj ET (b\\\n", 10, 10, { size: 10, color: [0, 0, 0] });
  expect(strFromU8(pdf.toBytes(), true)).toContain("(a\\) Tj ET \\(b\\\\ ) Tj ET");
});
