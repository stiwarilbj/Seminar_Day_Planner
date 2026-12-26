import { zipSync } from "fflate";
import { expect, test } from "vitest";
import { previewUpload } from "../../src/ingestion/upload";
import { bytes, readFixture, readRepositoryFile, TITLES } from "../helpers";

const FORM = bytes('Name,Email,Grade,Choice 1\n"Maya A",maya@example.test,12,Robotics Lab\n');

test.each(["responses.xlsx", "responses-libreoffice.xlsx"])("reads %s", async (name) => {
  const preview = await previewUpload(name, readFixture(name), "student", TITLES);
  expect(preview.rows.map((row) => row.messages)).toEqual([[], []]);
  expect(preview.rows[0]?.value).toEqual({
    fullName: "Maya A",
    email: "maya@example.test",
    grade: 12,
    preferences: ["Robotics Lab"],
    submittedAt: "2026-10-05T08:00:00Z",
  });
});

test("reads the first worksheet, with numbers, symbols, and an empty row", async () => {
  const { rows } = await previewUpload("s.xlsx", readFixture("seminars.xlsx"), "seminar");
  expect(rows.map((row) => row.rowNumber)).toEqual([2, 4]);
  expect(rows[0]?.value).toMatchObject({ title: "Women’s History", room: "201", periods: [1, 2] });
  expect(rows[1]?.value).toMatchObject({ title: "Film & Sound", capacity: 18, periods: [3] });
});

test("reads the matching table of a SQLite file, even one in WAL mode", async () => {
  const file = readFixture("school.db");
  expect((await previewUpload("a.db", file, "student", TITLES)).errorCount).toBe(0);
  expect((await previewUpload("a.sqlite", file, "seminar")).rows[0]?.value).toMatchObject({
    title: "Robotics Lab",
    room: "201",
  });
});

test("reads the ZIP Google Forms downloads, and explains other ZIPs", async () => {
  const upload = (files: Record<string, Uint8Array>) =>
    previewUpload("Seminar Day.csv.zip", zipSync(files), "student", TITLES);
  expect((await upload({ "Seminar Day.csv": FORM, "__MACOSX/a.csv": FORM })).readyCount).toBe(1);
  await expect(upload({ "a.csv": FORM, "b.csv": FORM })).rejects.toThrow("exactly one CSV");
  await expect(upload({ "a.txt": FORM })).rejects.toThrow("exactly one CSV");
  await expect(previewUpload("a.zip", bytes("not a zip"), "student")).rejects.toThrow(
    "could not be opened",
  );
});

test("refuses files that are too large, including ones hidden in a ZIP", async () => {
  const large = new Uint8Array(10_000_001).fill(65);
  await expect(previewUpload("a.csv", large, "student")).rejects.toThrow("limit is 10 MB");
  const bomb = zipSync({ "a.csv": large });
  expect(bomb.length).toBeLessThan(100_000);
  await expect(previewUpload("a.zip", bomb, "student")).rejects.toThrow("more than 10 MB");
});

test("reads files saved by older versions of Excel", async () => {
  const text = "Title,Presenter,Room,Capacity,Periods\nWomen\x92s History,Ms. Lee,201,18,1\n";
  const windows1252 = Uint8Array.from(text, (character) => character.charCodeAt(0));
  const { rows } = await previewUpload("a.csv", windows1252, "seminar");
  expect(rows[0]?.value).toMatchObject({ title: "Women’s History" });
});

test("a header can never be mistaken for code", async () => {
  const file =
    '[{"__proto__": {"grade": 12}, "constructor": "x", "Name": "Maya", "Email": "m@x.org"}]';
  const { rows } = await previewUpload("a.json", bytes(file), "student", TITLES);
  expect(rows[0]?.messages).toContain("Grade is missing.");
  expect(({} as Record<string, unknown>).grade).toBeUndefined();
});

test("the demo and the templates import cleanly", async () => {
  const seminars = await previewUpload("s.csv", readRepositoryFile("demo/seminars.csv"), "seminar");
  expect([seminars.rows.length, seminars.errorCount]).toEqual([18, 0]);
  const titles = seminars.rows.map((row) => (row.value as { title: string }).title);
  const demo = readRepositoryFile("demo/form_responses.csv");
  const { rows, warningCount, errorCount } = await previewUpload("r.csv", demo, "student", titles);
  expect([rows.length, warningCount, errorCount]).toEqual([249, 3, 0]);
  // The demo guide tells people to look for exactly these rows.
  expect(rows.filter((row) => row.status === "warning").map((row) => row.rowNumber)).toEqual([
    6, 13, 38,
  ]);
  for (const [name, target] of [
    ["seminars", "seminar"],
    ["form_responses", "student"],
  ] as const) {
    const template = readRepositoryFile(`templates/${name}_template.csv`);
    const preview = await previewUpload("t.csv", template, target);
    expect(preview.errorCount).toBe(0);
    expect([...preview.columns.values()]).not.toContain("ignored");
  }
});
