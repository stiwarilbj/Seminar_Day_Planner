import { fileURLToPath } from "node:url";
import { type BrowserContext, expect, type Page } from "@playwright/test";

export const PASSWORD = "correct horse battery";
export const repositoryFile = (path: string): string =>
  fileURLToPath(new URL(`../../../${path}`, import.meta.url));

export async function openDemo(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Seminar Day at a glance");
}

export async function createPlanner(page: Page, { save = false } = {}): Promise<void> {
  await page.goto("./");
  await page.getByLabel("School name").fill("Example High School");
  await page.getByLabel("Staff password").fill(PASSWORD);
  if (save) await page.getByLabel("Save on this computer").check();
  await page.getByRole("button", { name: "Create planner" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Seminar Day at a glance");
}

export async function signIn(page: Page, password = PASSWORD): Promise<void> {
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export const openPage = (page: Page, name: string): Promise<void> =>
  page.getByRole("navigation").getByRole("link", { name, exact: true }).click();

/** Read a file on the imports page, and wait for its review. */
export async function importFile(page: Page, path: string): Promise<void> {
  await page.locator("input[type=file]").setInputFiles(repositoryFile(path));
  await expect(page.getByText(/\d+ ready, \d+ warning, \d+ error/)).toBeVisible();
}

export async function importDemoFiles(page: Page): Promise<void> {
  await openPage(page, "Data imports");
  await importFile(page, "demo/seminars.csv");
  await page.getByRole("button", { name: "Confirm 18 rows" }).click();
  await importFile(page, "demo/form_responses.csv");
  await page.getByRole("button", { name: "Confirm 249 rows" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Build the seminar schedule");
}

export async function generateSchedule(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Generate schedule" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Schedule results", {
    timeout: 50_000,
  });
}

/** The addresses of every request that left this site. It must stay empty. */
export function watchForOutsideRequests(context: BrowserContext): string[] {
  const outside: string[] = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol !== "blob:" && url.host !== "localhost:4173") outside.push(request.url());
  });
  return outside;
}

/** What this site has stored in the browser, not counting its own files. */
export const readStorage = (page: Page) =>
  page.evaluate(async () => ({
    databases: (await indexedDB.databases()).map((item) => item.name),
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    cookies: document.cookie,
  }));

export const NOTHING_STORED = { databases: [], localStorage: 0, sessionStorage: 0, cookies: "" };
