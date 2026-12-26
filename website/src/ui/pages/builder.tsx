import { mdiCalendarMonth, mdiCheckCircle, mdiCircleOutline, mdiPlay } from "@mdi/js";
import { useState } from "preact/hooks";
import { getCounts, loadSchedulingProblem, saveSchedule } from "../../database/repository";
import { PlannerError, type SchedulingRules } from "../../domain/types";
import { parseExtraRule } from "../../ingestion/extra-rule";
import { checkBeforeScheduling } from "../../scheduling/preflight";
import { runSolver } from "../../scheduling/run-solver";
import { plannerStore } from "../../storage/planner-store";
import { Button } from "../components/button";
import { DataTable } from "../components/data-table";
import { Field, SearchField } from "../components/fields";
import { Icon } from "../components/icon";
import { Message } from "../components/message";
import { StaffLayout } from "../components/staff-layout";
import { MetricStrip, SatisfactionBar } from "../components/summaries";
import { notify, notifyError } from "../components/toasts";
import { usePlannerData } from "../planner-hooks";
import { currentRoute, navigate, ROUTES } from "../router";
import { type LatestSchedule, readLatestSchedule, SCHEDULE_COLUMNS } from "../schedule-table";

const SHOWN_PROBLEMS = 5;
const FIXED_RULES = [
  ["Periods", "4 periods"],
  ["Lunch pattern", "Balanced in periods 2 and 3"],
  ["Priority order", "1st choice, 2nd, 3rd, 4th, 5th, 6th"],
];

function readMaximumSize(text: string): number | null {
  if (text.trim() === "") return null;
  const size = Number(text);
  if (!Number.isInteger(size) || size < 1 || size > 500) {
    throw new PlannerError("Maximum seminar size must be a whole number from 1 to 500.");
  }
  return size;
}

/** Returns the new run's id. */
async function generateSchedule(rules: SchedulingRules): Promise<number> {
  const { db, revision } = plannerStore;
  const problem = loadSchedulingProblem(db);
  const { errors } = checkBeforeScheduling(problem, rules.maximumSeminarSize);
  if (errors.length > 0) throw new PlannerError(errors.join(" "));

  const { solution } = await runSolver(problem, rules);
  if (!solution) {
    throw new PlannerError(
      "The solver could not find a valid schedule. Review capacities and session availability.",
    );
  }
  if (plannerStore.revision !== revision || plannerStore.db !== db) {
    throw new PlannerError(
      "The data changed while the schedule was being made. Generate it again.",
    );
  }
  return plannerStore.change((current) => saveSchedule(current, solution, rules));
}

type ExtraRules = Omit<SchedulingRules, "maximumSeminarSize">;

function ExtraRuleBox({ onApply }: { onApply: (rules: Partial<ExtraRules>) => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const apply = () => {
    const rule = parseExtraRule(text);
    if (rule.warning) {
      setResult({ kind: "error", text: `${rule.warning} Nothing was applied.` });
      return;
    }
    if (rule.recognized.length === 0) {
      setResult({ kind: "error", text: "Type a rule first." });
      return;
    }
    onApply({
      ...(rule.prioritizeSeniors && { prioritizeSeniors: true }),
      ...(rule.prioritizeEarlierSubmissions && { prioritizeEarlierSubmissions: true }),
    });
    setResult({ kind: "ok", text: `Applied: ${rule.recognized.join(", ")}.` });
  };

  return (
    <>
      <Field label="Extra rule (optional)">
        <textarea
          rows={3}
          placeholder="Example: prioritize seniors and earlier submissions"
          value={text}
          onInput={(event) => setText(event.currentTarget.value)}
        />
      </Field>
      {result && <Message kind={result.kind}>{result.text}</Message>}
      <Button kind="primary" class="start" onClick={apply}>
        Apply rule
      </Button>
    </>
  );
}

function RunPreview({ schedule }: { schedule: LatestSchedule | null }) {
  const counts = usePlannerData(getCounts);
  const { errors, warnings } = usePlannerData((db) =>
    checkBeforeScheduling(loadSchedulingProblem(db)),
  );
  const problems = [...errors, ...warnings];
  const checklist = [
    { isReady: counts.students > 0, text: "Student choices are imported" },
    { isReady: errors.length === 0, text: "Rooms, presenters, and seats fit" },
    { isReady: schedule !== null, text: "Schedule generated. Export it from Results" },
  ];
  return (
    <section class="panel">
      <h2>Run preview</h2>
      <h3>Preference satisfaction (based on the last run)</h3>
      <SatisfactionBar satisfaction={schedule?.satisfaction ?? null} />
      <hr />
      <h3>Setup check</h3>
      {problems.length === 0 && <Message kind="ok">Ready to generate. No conflicts found.</Message>}
      {problems.slice(0, SHOWN_PROBLEMS).map((problem) => (
        <Message key={problem} kind="warning">
          {problem}
        </Message>
      ))}
      {problems.length > SHOWN_PROBLEMS && (
        <p class="hint">And {problems.length - SHOWN_PROBLEMS} more.</p>
      )}
      {problems.length > 0 && <a href={ROUTES.seminars}>Open seminars</a>}
      <hr />
      <h3>Action checklist</h3>
      <ul class="plain-list">
        {checklist.map((item) => (
          <li key={item.text} class="with-icon">
            <Icon
              path={item.isReady ? mdiCheckCircle : mdiCircleOutline}
              size={16}
              class={item.isReady ? "ok" : "faint"}
            />
            {item.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

function LatestScheduleTable({ schedule }: { schedule: LatestSchedule | null }) {
  const [search, setSearch] = useState("");
  return (
    <section class="panel flush">
      <header class="panel-header">
        <div class="with-icon">
          <h2>Latest schedule</h2>
          <span class="hint">{schedule?.rows.length ?? 0} students</span>
        </div>
        {schedule && <SearchField label="Filter students" value={search} onInput={setSearch} />}
      </header>
      {schedule ? (
        <DataTable
          label="Latest schedule"
          columns={SCHEDULE_COLUMNS}
          rows={schedule.rows}
          search={search}
          pageSize={8}
        />
      ) : (
        <div class="empty">
          <Icon path={mdiCalendarMonth} size={34} />
          <p class="hint">Generate a schedule to see student assignments here.</p>
        </div>
      )}
    </section>
  );
}

export function BuilderPage() {
  const counts = usePlannerData(getCounts);
  const schedule = usePlannerData(readLatestSchedule);
  const [maximumSize, setMaximumSize] = useState("");
  const [extraRules, setExtraRules] = useState<ExtraRules>({
    prioritizeSeniors: false,
    prioritizeEarlierSubmissions: false,
  });
  const [isBusy, setBusy] = useState(false);

  const generate = async () => {
    setBusy(true);
    const dismiss = notify(
      "Building the schedule. This takes seconds for a small school and up to a minute for a large one.",
      "busy",
    );
    try {
      const maximumSeminarSize = readMaximumSize(maximumSize);
      const runId = await generateSchedule({ maximumSeminarSize, ...extraRules });
      notify(`Schedule run ${runId} is ready.`);
      if (currentRoute() === "builder") navigate("results");
    } catch (error) {
      notifyError(error);
    } finally {
      dismiss();
      setBusy(false);
    }
  };

  return (
    <StaffLayout
      active="builder"
      title="Build the seminar schedule"
      subtitle="Check your data, set the rules, and make a fair schedule."
      actions={
        <Button kind="primary" icon={mdiPlay} isBusy={isBusy} onClick={generate}>
          Generate schedule
        </Button>
      }
    >
      <MetricStrip counts={counts} />
      <div class="two-column">
        <section class="panel">
          <h2>Scheduling rules</h2>
          <div class="form-grid">
            {FIXED_RULES.map(([label, value]) => (
              <div class="field" key={label}>
                <span class="field-label">{label}</span>
                <span class="fixed-value">{value}</span>
              </div>
            ))}
            <Field label="Maximum seminar size (optional)">
              <input
                type="number"
                min={1}
                max={500}
                placeholder="Blank uses each capacity"
                value={maximumSize}
                onInput={(event) => setMaximumSize(event.currentTarget.value)}
              />
            </Field>
          </div>
          <ExtraRuleBox onApply={(rules) => setExtraRules({ ...extraRules, ...rules })} />
        </section>
        <RunPreview schedule={schedule} />
      </div>
      <LatestScheduleTable schedule={schedule} />
    </StaffLayout>
  );
}
