# Website

The website does what the desktop app does, at <https://stiwarilbj.github.io/Seminar_Day_Planner/>. It runs entirely in the visitor's browser. There is no server, so there is nowhere for student data to go.

## Turn it on

You only do this once.

1. On GitHub, open **Settings > Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Merge this code into `main`. The **Website** workflow tests the site and publishes it in a few minutes.

If the workflow ran before step 2, open **Actions > Website** and click **Run workflow**.

## How it differs from the desktop app

Both use the same rules and import the same files. Automated tests compare them.

| | Desktop app | Website |
| --- | --- | --- |
| Install | Python | Nothing |
| Student form | Any device on the school network | Only the computer where the planner is open |
| Where data is kept | A database file | In the tab, or encrypted in the browser if you choose |
| Forgotten password | Edit `.env` | Cannot be recovered |
| Student ID column | Saved | Ignored, because no schedule needs it |
| Scheduler | OR-Tools | HiGHS |

Both schedulers find the best possible score. When two schedules are equally good, they may pick different ones.

**Collecting choices from students' own devices needs a server that stores them.** This site has none on purpose. Use a [Google Form](school-guide.md#google-form-questions) and import its responses, or run the desktop app on the school network.

## Privacy and security

| Risk | What protects against it |
| --- | --- |
| Data is sent somewhere | There is no server, and a content security policy stops the browser from contacting other sites |
| Data is left on a shared computer | Nothing is saved unless staff turn on **Save on this computer** |
| Someone copies the saved planner | It is encrypted with AES-256. The key is made from the password with 600,000 rounds of PBKDF2 |
| A student opens the staff pages | They close when the student form opens, and need the password again |
| An imported file contains code | Imported text is only ever shown as text. Spreadsheet formulas are disarmed in exports |
| A package is tampered with | Five small packages with exact versions and checksums, and no scripts from other sites |
| Another site shows this page in a frame | The page refuses to run |

Two limits to know about:

- The staff password keeps students out of the staff pages. It does not stop an expert who has the unlocked computer, because the open planner is in the browser's memory.
- GitHub logs the internet address of every visitor to a Pages site. It cannot see what they do in the planner.

The privacy tests in `tests/e2e/privacy.spec.ts` check these promises before every release.

## Reliability

- A change is saved completely or not at all.
- If saving fails, a banner says so and offers a backup.
- Closing a tab with unsaved work shows a warning.
- A saved planner opens in one tab at a time, so two tabs cannot overwrite each other.
- The site works without a connection after the first visit. A new release never breaks a tab that is already open.
- If a page crashes, the data stays in memory and can be downloaded.

## Work on it

You need [Node.js 22](https://nodejs.org/) or newer.

```bash
cd website
npm ci
npm run dev
```

Before you push:

```bash
npm run lint
npm test
npm run build
npx playwright install chromium
npm run e2e
```

```text
website/
├── src/
│   ├── database/    The schema, and every SQL query
│   ├── domain/      Shared types, fixed rules, and input checks
│   ├── ingestion/   CSV, ZIP, Excel, JSON, SQLite, and pasted text
│   ├── scheduling/  Setup checks, the solver, and schedule validation
│   ├── exports/     PDFs, spreadsheets, and the ZIP
│   ├── storage/     Encryption, saving, and the open planner
│   └── ui/          Pages and components
├── tests/
│   ├── unit/        Each part alone, including the database's normal forms
│   ├── parity/      The website against results recorded from the Python app
│   └── e2e/         The built site in a real browser
├── service-worker.js   Keeps the site working offline
└── vite-plugins.ts     Adds the security policy and the offline file list
```

### Common changes

| To change | Do this |
| --- | --- |
| The database | Add a file to `src/database/migrations` and list it in `planner-database.ts`. Never edit an old one, because saved planners rely on it. Then update the [database guide](website-database.md) |
| An importing or scheduling rule | Change the Python app and the website, then run `python website/tests/parity/generate_expected.py`. The workflow fails if they disagree |
| A package | Merge the weekly Dependabot pull request once its checks pass |
