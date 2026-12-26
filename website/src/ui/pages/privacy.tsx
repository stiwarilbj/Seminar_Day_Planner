import { PageTitle } from "../components/page-title";
import { PublicLayout } from "../components/public-layout";
import { ROUTES } from "../router";

const SOURCE = "https://github.com/stiwarilbj/Seminar_Day_Planner";
const GITHUB_PAGES =
  "https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection";

export function PrivacyPage() {
  return (
    <PublicLayout links={<a href={ROUTES.start}>Home</a>}>
      <article class="prose">
        <PageTitle>Privacy</PageTitle>
        <p class="lead">
          This site does not collect data. Student names, emails, and choices stay on your computer.
        </p>

        <h2>What happens to student data</h2>
        <p>
          The planner is a page that runs inside your browser. When you open a file, the page reads
          it on your computer. The database, the scheduler, and the PDFs are all made there too.
          There is no server to send anything to. The browser is also told to block this page from
          connecting to any other site.
        </p>

        <h2>Where it is kept</h2>
        <ul>
          <li>
            <strong>In this tab only.</strong> This is the default. Closing the tab erases
            everything.
          </li>
          <li>
            <strong>On this computer, if you choose it.</strong> The planner is encrypted with your
            password (AES-256) before it is saved in the browser. Without the password it cannot be
            read, and it cannot be recovered.
          </li>
          <li>
            <strong>In files you download.</strong> Backups are encrypted the same way. The schedule
            ZIP is not encrypted, because staff need to open it. Treat it like any student record.
          </li>
        </ul>

        <h2>What is never used</h2>
        <p>
          There are no accounts, cookies, analytics, ads, or fonts and scripts from other companies.
          If an imported file has a student ID column, the planner ignores it.
        </p>

        <h2>What GitHub can see</h2>
        <p>
          GitHub hosts this page. Like any web host, it logs the internet address of visitors for
          security. It sees that someone opened the page, never what they did in it. Read{" "}
          <a href={GITHUB_PAGES} rel="noreferrer">
            what GitHub says about this
          </a>
          .
        </p>

        <h2>What to watch for</h2>
        <p>
          The staff password closes the staff pages while students use the form at the same
          computer. It does not stop someone with technical skills from reading an open planner, so
          do not leave that computer unattended. Anyone can check how this works in the{" "}
          <a href={SOURCE} rel="noreferrer">
            source code
          </a>
          .
        </p>
      </article>
    </PublicLayout>
  );
}
