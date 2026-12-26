/** Checks every page against WCAG 2.2 A and AA with axe, and the parts axe cannot see by hand. */

import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { generateSchedule, importFile, openDemo, openPage } from "./helpers";

/** Waits for the content first, or the check could run on a blank page or the one before. */
async function expectAccessible(content: Locator): Promise<void> {
  await expect(content).toBeVisible();
  const page = content.page();
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const problems = violations.map(
    ({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(" / ")}`,
  );
  expect(problems, String(content)).toEqual([]);
}

const pageTitled = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const dialogTitled = (page: Page, name: string) => page.getByRole("dialog", { name });

test("the public pages are accessible", async ({ page }) => {
  await page.goto("./");
  await expectAccessible(pageTitled(page, "Plan a fair Seminar Day"));
  await page.getByRole("button", { name: "Open a backup" }).click();
  await expectAccessible(dialogTitled(page, "Open a backup"));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("button", { name: "Open a backup" })).toBeFocused();
  await page.getByRole("link", { name: "Privacy" }).click();
  await expectAccessible(pageTitled(page, "Privacy"));
});

test("the staff pages and the student form are accessible", async ({ page }) => {
  await openDemo(page);
  await expectAccessible(pageTitled(page, "Seminar Day at a glance"));
  await openPage(page, "Data imports");
  await importFile(page, "demo/form_responses.csv");
  await expectAccessible(pageTitled(page, "Bring in your data"));
  await openPage(page, "Seminars");
  await page.getByRole("button", { name: "Add seminar" }).click();
  await expectAccessible(dialogTitled(page, "Add seminar"));
  await page.keyboard.press("Escape");
  await openPage(page, "Schedule builder");
  await expectAccessible(pageTitled(page, "Build the seminar schedule"));
  await generateSchedule(page);
  await expectAccessible(pageTitled(page, "Schedule results"));
  await openPage(page, "Settings");
  await expectAccessible(pageTitled(page, "Settings"));
  await openPage(page, "Overview");
  await page.getByRole("link", { name: "Open student form" }).click();
  await expectAccessible(pageTitled(page, "Choose your Seminar Day sessions"));
  await page.getByRole("link", { name: "Staff sign in" }).click();
  await expectAccessible(pageTitled(page, "Staff sign in"));
});

test("a keyboard is enough to move around", async ({ page }) => {
  await openDemo(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(page).toHaveTitle("Seminar Day at a glance | Seminar Day Planner");
  await page.getByRole("button", { name: "Skip to the page" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Open student form" })).toBeFocused();
});

// If the focus moved later, it would leave a box that someone had already started to type in.
test("a new page takes the focus as soon as it is drawn", async ({ page }) => {
  await openDemo(page);
  const isFocused = await page.evaluate(
    () =>
      new Promise((resolve) => {
        new MutationObserver((_, observer) => {
          const heading = document.querySelector("h1");
          if (heading?.textContent !== "Build the seminar schedule") return;
          observer.disconnect();
          resolve(document.activeElement === heading);
        }).observe(document.body, { childList: true, subtree: true, characterData: true });
        location.hash = "#/staff/builder";
      }),
  );
  expect(isFocused).toBe(true);
});
