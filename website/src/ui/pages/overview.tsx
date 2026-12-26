import {
  mdiArrowRight,
  mdiCalendarMonth,
  mdiChartBar,
  mdiCheckCircle,
  mdiCircleOutline,
  mdiOpenInNew,
} from "@mdi/js";
import { getCounts, getLatestRun, listSeminars } from "../../database/repository";
import { plannerStore } from "../../storage/planner-store";
import { ButtonLink } from "../components/button";
import { DataTable } from "../components/data-table";
import { Icon } from "../components/icon";
import { Message } from "../components/message";
import { StaffLayout } from "../components/staff-layout";
import { MetricStrip } from "../components/summaries";
import { usePlannerData } from "../planner-hooks";
import { ROUTES, type RouteName } from "../router";
import { runStatus, SEMINAR_COLUMNS, seminarRow } from "../seminar-table";

const PREVIEW_ROWS = 6;

export function OverviewPage() {
  const counts = usePlannerData(getCounts);
  const seminars = usePlannerData(listSeminars);
  const latest = usePlannerData(getLatestRun);

  const checks: { isReady: boolean; title: string; text: string; route: RouteName }[] = [
    {
      isReady: counts.students > 0,
      title: "Student preferences",
      text: `${counts.students} student records are ready.`,
      route: "imports",
    },
    {
      isReady: counts.seminars > 0,
      title: "Seminar offerings",
      text: `${counts.seminars} seminars and ${counts.sessions} sessions are configured.`,
      route: "seminars",
    },
    {
      isReady: latest !== null,
      title: "Generated schedule",
      text: latest
        ? `Run ${latest.id} is ready to review.`
        : "Generate the first schedule when the data is ready.",
      route: "builder",
    },
  ];
  const setup = [
    ["Period plan", "Four total periods"],
    ["Student schedule", "Three seminars and one lunch"],
    ["Lunch pattern", "Balanced between periods 2 and 3"],
    [
      "Data storage",
      plannerStore.isSavedOnDevice ? "Encrypted on this computer" : "Only in this browser tab",
    ],
  ];

  return (
    <StaffLayout
      active="overview"
      title="Seminar Day at a glance"
      subtitle="See what is ready and what still needs attention."
      actions={
        <>
          <ButtonLink to="submit" icon={mdiOpenInNew}>
            Open student form
          </ButtonLink>
          <ButtonLink to="builder" kind="primary" icon={mdiCalendarMonth}>
            Build schedule
          </ButtonLink>
        </>
      }
    >
      <MetricStrip counts={counts} />
      <div class="overview-grid">
        <section class="panel">
          <h2>Planning checklist</h2>
          <ul class="checklist">
            {checks.map((check) => (
              <li key={check.title}>
                <Icon
                  path={check.isReady ? mdiCheckCircle : mdiCircleOutline}
                  size={21}
                  class={check.isReady ? "ok" : "faint"}
                />
                <div>
                  <strong>{check.title}</strong>
                  <span class="hint">{check.text}</span>
                </div>
                <a
                  class="icon-button"
                  href={ROUTES[check.route]}
                  aria-label={`Open ${check.title.toLowerCase()}`}
                >
                  <Icon path={mdiArrowRight} />
                </a>
              </li>
            ))}
          </ul>
        </section>
        <section class="panel">
          <h2>Today’s setup</h2>
          <dl class="facts">
            {setup.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <hr />
          {latest ? (
            <>
              <h3>Latest run</h3>
              <Message kind="ok">
                Run {latest.id}: {runStatus(latest)}
              </Message>
              <ButtonLink to="results" icon={mdiChartBar}>
                Review results
              </ButtonLink>
            </>
          ) : (
            <p class="hint">No schedule has been generated yet.</p>
          )}
        </section>
      </div>
      <section class="panel flush">
        <header class="panel-header">
          <h2>Seminar readiness</h2>
          <span class="hint">
            Showing {Math.min(PREVIEW_ROWS, seminars.length)} of {seminars.length}
          </span>
        </header>
        <DataTable
          label="Seminar readiness"
          columns={SEMINAR_COLUMNS}
          rows={seminars.slice(0, PREVIEW_ROWS).map(seminarRow)}
          isPreview
          emptyText="No seminars have been added yet."
        />
      </section>
    </StaffLayout>
  );
}
