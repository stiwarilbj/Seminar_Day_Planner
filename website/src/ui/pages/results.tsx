import { mdiArrowLeft, mdiCalendarMonth, mdiChartBar, mdiDownload } from "@mdi/js";
import { useState } from "preact/hooks";
import { getLatestRun } from "../../database/repository";
import { buildExport } from "../../exports/bundle";
import { validateSchedule } from "../../scheduling/validate";
import { plannerStore } from "../../storage/planner-store";
import { Button, ButtonLink } from "../components/button";
import { DataTable } from "../components/data-table";
import { SearchField } from "../components/fields";
import { Icon } from "../components/icon";
import { Message } from "../components/message";
import { StaffLayout } from "../components/staff-layout";
import { SatisfactionBar } from "../components/summaries";
import { notify, notifyError } from "../components/toasts";
import { downloadFile } from "../download";
import { usePlannerData } from "../planner-hooks";
import { readLatestSchedule, SCHEDULE_COLUMNS } from "../schedule-table";
import { runStatus } from "../seminar-table";

const SHOWN_PROBLEMS = 4;

function ExportButton({ isReady }: { isReady: boolean }) {
  const [isBusy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    await new Promise((resolve) => setTimeout(resolve, 50)); // Let the button show it is working.
    try {
      const run = getLatestRun(plannerStore.db);
      if (!run) return;
      const bundle = buildExport(plannerStore.db, run);
      downloadFile(bundle.filename, bundle.archive, "application/zip");
      notify(
        `Created ${bundle.studentCount} student schedules and ${bundle.attendanceCount} attendance lists.`,
      );
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      kind="primary"
      icon={mdiDownload}
      disabled={!isReady}
      isBusy={isBusy}
      onClick={download}
    >
      Export schedule ZIP
    </Button>
  );
}

function Results() {
  const schedule = usePlannerData(readLatestSchedule);
  const problems = usePlannerData((db) => {
    const run = getLatestRun(db);
    return run ? validateSchedule(db, run.id) : [];
  });
  const [search, setSearch] = useState("");

  if (!schedule) {
    return (
      <section class="panel empty">
        <Icon path={mdiChartBar} size={44} />
        <h2>No schedule results yet</h2>
        <p class="hint">Finish setup, then generate a schedule in the builder.</p>
        <ButtonLink to="builder" kind="primary" icon={mdiCalendarMonth}>
          Open schedule builder
        </ButtonLink>
      </section>
    );
  }

  const { run, satisfaction, rows } = schedule;
  const summary = [
    ["Students", satisfaction.studentsTotal],
    ["Received a ranked choice", satisfaction.studentsTotal - satisfaction.unranked],
    ["Received a top-two choice", satisfaction.firstChoice + satisfaction.secondChoice],
    ["Lunch in period 2", satisfaction.lunchPeriod2],
    ["Lunch in period 3", satisfaction.lunchPeriod3],
  ];
  return (
    <>
      <div class="overview-grid">
        <section class="panel">
          <header class="split">
            <div>
              <h2>Run {run.id}</h2>
              <span class="hint">Solver status: {runStatus(run)}</span>
            </div>
            <Message kind={problems.length > 0 ? "warning" : "ok"}>
              {problems.length > 0 ? "Needs attention" : "Validated"}
            </Message>
          </header>
          <h3>Best preference received by each student</h3>
          <SatisfactionBar satisfaction={satisfaction} />
        </section>
        <section class="panel">
          <h2>Run summary</h2>
          <dl class="facts">
            {summary.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {problems.length > 0 && <hr />}
          {problems.slice(0, SHOWN_PROBLEMS).map((problem) => (
            <Message key={problem} kind="warning">
              {problem}
            </Message>
          ))}
          {problems.length > SHOWN_PROBLEMS && (
            <p class="hint">And {problems.length - SHOWN_PROBLEMS} more.</p>
          )}
        </section>
      </div>
      <section class="panel flush">
        <header class="panel-header">
          <div>
            <h2>Student schedules</h2>
            <span class="hint">
              {rows.length} students in run {run.id}
            </span>
          </div>
          <SearchField label="Filter students" value={search} onInput={setSearch} />
        </header>
        <DataTable
          label="Student schedules"
          columns={SCHEDULE_COLUMNS}
          rows={rows}
          search={search}
        />
      </section>
    </>
  );
}

export function ResultsPage() {
  const isReady = usePlannerData((db) => getLatestRun(db) !== null);
  return (
    <StaffLayout
      active="results"
      title="Schedule results"
      subtitle="Review the latest run, check fairness, and download every schedule."
      actions={
        <>
          <ButtonLink to="builder" icon={mdiArrowLeft}>
            Back to builder
          </ButtonLink>
          <ExportButton isReady={isReady} />
        </>
      }
    >
      <Results />
    </StaffLayout>
  );
}
