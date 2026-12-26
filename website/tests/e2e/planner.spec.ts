/** The same jobs staff and students do in the desktop app. */

import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { unzipSync } from "fflate";
import {
  createPlanner,
  generateSchedule,
  importDemoFiles,
  importFile,
  openDemo,
  openPage,
  signIn,
} from "./helpers";

test("the demo makes a schedule and exports it", async ({ page }) => {
  await openDemo(page);
  await expect(page.getByText("248 student records are ready.")).toBeVisible();
  await openPage(page, "Schedule builder");
  await expect(page.getByText("Ready to generate. No conflicts found.")).toBeVisible();
  await generateSchedule(page);
  await expect(page.getByText("Validated")).toBeVisible();
  await expect(page.getByText("Solver status: Optimal")).toBeVisible();
  await expect(page.getByText("1st choice 100% (248)")).toBeVisible();

  await page.getByRole("button", { name: "Student", exact: true }).click();
  await page.getByLabel("Filter students").fill("maya");
  await expect(page.getByRole("row", { name: /maya/i }).first()).toBeVisible();

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export schedule ZIP" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("seminar-day-schedule-run-1.zip");
  const files = Object.keys(unzipSync(new Uint8Array(readFileSync(await download.path()))));
  expect(files.filter((name) => name.startsWith("student_schedules/"))).toHaveLength(248);
  expect(files).toEqual(
    expect.arrayContaining([
      "master_schedule.csv",
      "assignment_audit.csv",
      "schedule_summary.json",
      "seminar_day_schedule.xlsx",
    ]),
  );
});

test("staff import real files, review the problems, and make a schedule", async ({ page }) => {
  await createPlanner(page);
  await openPage(page, "Data imports");
  await expect(page.getByText("Nothing opened yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm rows" })).toBeDisabled();

  // The wrong kind of file is explained, not imported.
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "notes.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") });
  await expect(page.getByText("0 ready, 0 warning, 1 error")).toBeVisible();

  await importFile(page, "demo/seminars.csv");
  await page.getByRole("button", { name: "Confirm 18 rows" }).click();
  await importFile(page, "demo/form_responses.csv");
  await expect(page.getByText("249 ready, 3 warning, 0 error")).toBeVisible();
  await page.getByLabel("Issues only").check();
  const rowNumbers = page.locator("tbody tr td:first-child");
  await expect(rowNumbers).toHaveText(["6", "13", "38"]);

  await page.getByRole("button", { name: "Confirm 249 rows" }).click();
  await expect(page.getByText("248 students").first()).toBeVisible();
  await page.getByLabel("Extra rule (optional)").fill("prioritize seniors");
  await page.getByRole("button", { name: "Apply rule" }).click();
  await expect(page.getByText("Applied: prioritize seniors.")).toBeVisible();
  await generateSchedule(page);
  await expect(page.getByText("Validated")).toBeVisible();
});

test("a schedule that cannot fit is explained", async ({ page }) => {
  await openDemo(page);
  await openPage(page, "Schedule builder");
  await page.getByLabel("Maximum seminar size (optional)").fill("2");
  await page.getByRole("button", { name: "Generate schedule" }).click();
  await expect(page.getByText(/Period 1 needs 248 seminar seats but only has/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Generate schedule" })).toBeEnabled();
});

test("staff add, edit, and remove seminars", async ({ page }) => {
  await createPlanner(page);
  await openPage(page, "Seminars");
  await page.getByRole("button", { name: "Edit selected" }).click();
  await expect(page.getByText("Select a seminar row first.")).toBeVisible();

  await page.getByRole("button", { name: "Add seminar" }).click();
  await page.getByRole("button", { name: "Save seminar" }).click();
  await expect(page.getByText("Title is missing.")).toBeVisible();
  await page.getByLabel("Seminar title").fill("Robotics Lab");
  await page.getByLabel("Presenter").fill("Mr. Harris");
  await page.getByLabel("Room").fill("201");
  await page.getByRole("checkbox", { name: "4" }).uncheck();
  await page.getByRole("button", { name: "Save seminar" }).click();
  await expect(
    page.getByRole("row", { name: "Robotics Lab Mr. Harris 201 18 1, 2, 3" }),
  ).toBeVisible();

  await page.getByRole("radio", { name: "Select Robotics Lab" }).check();
  await page.getByRole("button", { name: "Edit selected" }).click();
  await page.getByLabel("Capacity").fill("30");
  await page.getByRole("button", { name: "Save seminar" }).click();
  await expect(page.getByRole("cell", { name: "30", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Remove selected" }).click();
  await page.getByRole("button", { name: "Remove seminar" }).click();
  await expect(page.getByText("0 active seminars")).toBeVisible();
});

test("students use the form without reaching the staff pages", async ({ page }) => {
  await createPlanner(page);
  await page.getByRole("link", { name: "Open student form" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The form is not open yet");

  await page.getByRole("link", { name: "Staff sign in" }).click();
  await signIn(page, "not the password");
  await expect(page.getByText("That password did not match.")).toBeVisible();
  await signIn(page);
  await importDemoFiles(page);
  await openPage(page, "Overview");
  await page.getByRole("link", { name: "Open student form" }).click();

  const submit = page.getByRole("button", { name: "Submit preferences" });
  await expect(submit).toBeDisabled();
  await page.getByLabel("Full name (required)").fill("Zoë Nguyễn");
  await page.getByLabel("School email (required)").fill("zoe@student.example.test");
  await page.getByRole("radio", { name: "12" }).check();
  for (let choice = 1; choice <= 6; choice++) {
    // The first two are the same on purpose.
    await page.getByLabel(`Choice ${choice}`, { exact: true }).selectOption({
      index: Math.max(1, choice - 1),
    });
  }
  await page.getByLabel(/I have reviewed/).check();
  await expect(page.getByText("Choose each seminar only once.")).toBeVisible();
  await expect(submit).toBeDisabled();
  await page.getByLabel("Choice 1", { exact: true }).selectOption({ index: 8 });
  await page.getByRole("button", { name: "Move choice 1 down" }).click();
  await submit.click();
  await expect(page.getByText("Your preferences are saved. You’re all set!")).toBeVisible();
  await expect(page.getByLabel("Full name (required)")).toHaveValue("");

  // The staff pages closed when the form opened, and going back does not open them.
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Staff sign in");
  await signIn(page);
  await expect(page.getByText("249 student records are ready.")).toBeVisible();
});

test("the phone layout has a menu and never scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await openDemo(page);
  for (const name of ["Data imports", "Seminars", "Schedule builder", "Results", "Settings"]) {
    await expect(page.getByRole("link", { name, exact: true })).toBeHidden();
    await page.getByRole("button", { name: "Menu" }).click();
    await openPage(page, name);
    await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, name).toBeLessThanOrEqual(0);
  }
});
