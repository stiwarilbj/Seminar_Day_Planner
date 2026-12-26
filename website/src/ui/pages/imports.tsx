import {
  mdiAccountGroup,
  mdiAlertCircleOutline,
  mdiAlertOutline,
  mdiArrowRight,
  mdiBookOpenVariant,
  mdiCheck,
  mdiClipboardTextOutline,
  mdiCodeJson,
  mdiDatabase,
  mdiDownload,
  mdiFileDocumentOutline,
  mdiInformationOutline,
  mdiPlay,
  mdiTable,
} from "@mdi/js";
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import studentTemplate from "../../../../templates/form_responses_template.csv?url";
import seminarTemplate from "../../../../templates/seminars_template.csv?url";
import { listSeminars } from "../../database/repository";
import { MAX_FILE_BYTES } from "../../domain/rules";
import { plural } from "../../domain/text";
import { PlannerError, type Target } from "../../domain/types";
import { confirmImport } from "../../ingestion/confirm";
import type { ImportPreview } from "../../ingestion/preview";
import { previewText } from "../../ingestion/sentences";
import { previewUpload } from "../../ingestion/upload";
import { plannerStore } from "../../storage/planner-store";
import { Button, ButtonLink } from "../components/button";
import { DataTable } from "../components/data-table";
import { Segmented } from "../components/fields";
import { FileDrop } from "../components/file-drop";
import { Icon } from "../components/icon";
import { Message } from "../components/message";
import { StaffLayout } from "../components/staff-layout";
import { notify, notifyError } from "../components/toasts";
import { REVIEW_COLUMNS, reviewRows } from "../import-table";
import { usePlannerData } from "../planner-hooks";
import { navigate } from "../router";

type Source = "files" | "json" | "sqlite" | "text";

const SOURCES: { value: Source; label: string; icon: string; accept: string }[] = [
  {
    value: "files",
    label: "CSV, ZIP, Excel",
    icon: mdiTable,
    accept: ".csv,.zip,.tsv,.xlsx,.xlsm",
  },
  { value: "json", label: "JSON", icon: mdiCodeJson, accept: ".json" },
  { value: "sqlite", label: "SQLite", icon: mdiDatabase, accept: ".db,.sqlite,.sqlite3" },
  { value: "text", label: "Paste text", icon: mdiClipboardTextOutline, accept: "" },
];

const TARGETS: { value: Target; label: string }[] = [
  { value: "student", label: "Students" },
  { value: "seminar", label: "Seminars" },
];

const WORDING = {
  student: {
    files: "Upload the file Google Forms downloads (.csv or .csv.zip) exactly as is.",
    example:
      "Maya Anderson, grade 12, maya@student.example.test, wants Robotics Lab, then Film Scoring, then Climate Science",
    template: { url: studentTemplate, filename: "form_responses_template.csv" },
  },
  seminar: {
    files: "Upload your filled-in seminars template, as CSV or Excel.",
    example: "Robotics Lab with Mr. Harris in Engineering 201, capacity 18, periods 1, 2, 3, 4",
    template: { url: seminarTemplate, filename: "seminars_template.csv" },
  },
};

interface Review {
  preview: ImportPreview;
  /** Where the rows came from: a file name, or "Pasted text". */
  origin: string;
}

function Steps({ current }: { current: number }) {
  return (
    <ol class="import-steps">
      {["Upload", "Review", "Confirm"].map((label, index) => (
        <li key={label} aria-current={index + 1 === current ? "step" : undefined}>
          <span class="step-badge">{index + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

function PasteText({ target, onParse }: { target: Target; onParse: (text: string) => void }) {
  const { example } = WORDING[target];
  const [text, setText] = useState(plannerStore.isDemo ? example : "");
  return (
    <>
      <p class="hint">One record per line. Example: {example}</p>
      <textarea
        rows={7}
        aria-label="Text to import"
        value={text}
        onInput={(event) => setText(event.currentTarget.value)}
      />
      <Button kind="primary" class="start" icon={mdiPlay} onClick={() => onParse(text)}>
        Parse text
      </Button>
    </>
  );
}

function SourcePanel({
  target,
  hasSeminars,
  onTarget,
  onReview,
}: {
  target: Target;
  hasSeminars: boolean;
  onTarget: (target: Target) => void;
  onReview: (review: Review) => void;
}) {
  const [source, setSource] = useState<Source>("files");
  const titles = usePlannerData((db) => listSeminars(db).map((seminar) => seminar.title));
  const { accept } = SOURCES.find((item) => item.value === source) ?? { accept: "" };
  const { template, files } = WORDING[target];
  const hints: Record<Exclude<Source, "text">, string> = {
    files,
    json: "Use a list of objects or a students or seminars array.",
    sqlite: "Reads the students or seminars table, or the first table in the file.",
  };

  const readFile = async (file: File) => {
    try {
      if (file.size > MAX_FILE_BYTES) {
        throw new PlannerError("That file is too large. The limit is 10 MB.");
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const preview = await previewUpload(file.name, bytes, target, titles);
      onReview({ preview, origin: file.name });
    } catch (error) {
      notifyError(error);
    }
  };
  const readText = (text: string) => {
    try {
      if (!text.trim()) throw new PlannerError("Type or paste at least one line first.");
      onReview({ preview: previewText(text, target, titles), origin: "Pasted text" });
    } catch (error) {
      notifyError(error);
    }
  };

  return (
    <section class="panel">
      <header class="split">
        <h2>Import source</h2>
        <Segmented label="What to import" options={TARGETS} value={target} onChange={onTarget} />
      </header>
      {target === "student" && !hasSeminars && (
        <Message kind="error">Import seminars first. Student choices are matched to them.</Message>
      )}
      <div class="sources">
        {SOURCES.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={item.value === source}
            onClick={() => setSource(item.value)}
          >
            <Icon path={item.icon} />
            {item.label}
          </button>
        ))}
      </div>
      {source === "text" ? (
        <PasteText key={target} target={target} onParse={readText} />
      ) : (
        <>
          <FileDrop label={`Open your ${target}s file`} accept={accept} onFile={readFile} />
          <p class="hint">{hints[source]} The file is read in this browser and never sent.</p>
        </>
      )}
      {source === "files" && (
        <a class="button secondary start" href={template.url} download={template.filename}>
          <Icon path={mdiDownload} size={18} />
          Download {target}s template
        </a>
      )}
    </section>
  );
}

function ReviewPanel({ target, preview }: { target: Target; preview: ImportPreview | null }) {
  const [isIssuesOnly, setIssuesOnly] = useState(false);
  return (
    <section class="panel flush">
      <header class="panel-header">
        <div>
          <h2>Review parsed {target}s</h2>
          <span class="hint" aria-live="polite">
            {preview
              ? `${preview.readyCount} ready, ${preview.warningCount} warning, ${preview.errorCount} error`
              : "Parse or upload data to begin review."}
          </span>
        </div>
        {preview && (
          <label class="with-icon">
            <input
              type="checkbox"
              checked={isIssuesOnly}
              onChange={(event) => setIssuesOnly(event.currentTarget.checked)}
            />
            Issues only
          </label>
        )}
      </header>
      {preview ? (
        <DataTable
          key={preview.target}
          label={`Parsed ${target}s`}
          columns={REVIEW_COLUMNS[preview.target]}
          rows={reviewRows(preview, isIssuesOnly)}
          emptyText="No rows have issues."
        />
      ) : (
        <div class="empty">
          <Icon path={mdiTable} size={34} />
          <p class="hint">No rows to review yet.</p>
        </div>
      )}
    </section>
  );
}

function SummaryBlock({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <section>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function ImportSummary({ target, review }: { target: Target; review: Review | null }) {
  const preview = review?.preview;
  return (
    <aside class="panel flush summary-rail">
      <section>
        <h2>Import check</h2>
      </section>
      <SummaryBlock title="Source">
        <p class="with-icon">
          <Icon path={mdiFileDocumentOutline} size={22} />
          <span class="break">{review?.origin ?? "Nothing opened yet"}</span>
        </p>
      </SummaryBlock>
      <SummaryBlock title="Ready to save">
        <p class="with-icon">
          <Icon path={target === "student" ? mdiAccountGroup : mdiBookOpenVariant} size={22} />
          {preview?.readyCount ?? 0} {target}s
        </p>
      </SummaryBlock>
      {preview && preview.columns.size > 0 && (
        <SummaryBlock title="Matched fields">
          <ul class="plain-list">
            {[...preview.columns].map(([header, field]) => (
              <li key={header} class="with-icon">
                <span class="truncate" title={header}>
                  {header}
                </span>
                <Icon path={mdiArrowRight} size={14} class="faint" />
                <strong class={field === "ignored" ? "ignored" : undefined}>
                  {field.replaceAll("_", " ")}
                </strong>
              </li>
            ))}
          </ul>
        </SummaryBlock>
      )}
      <SummaryBlock title="Needs attention">
        <p class="with-icon">
          <Icon path={mdiAlertCircleOutline} class="error" />
          {preview?.errorCount ?? 0} errors
        </p>
        <p class="with-icon">
          <Icon path={mdiAlertOutline} class="warning" />
          {preview?.warningCount ?? 0} warnings
        </p>
      </SummaryBlock>
      <SummaryBlock title="Importing again">
        <p class="hint">
          A student with the same email, or a seminar with the same title, is updated instead of
          added twice.
        </p>
      </SummaryBlock>
      <section>
        <p class="with-icon">
          <Icon path={mdiInformationOutline} size={18} />
          Nothing is saved until you confirm.
        </p>
      </section>
    </aside>
  );
}

export function ImportsPage() {
  const hasSeminars = usePlannerData((db) => listSeminars(db).length > 0);
  const [target, setTarget] = useState<Target>(hasSeminars ? "student" : "seminar");
  const [review, setReview] = useState<Review | null>(null);
  const preview = review?.preview ?? null;

  const confirm = () => {
    if (!preview) return;
    try {
      const count = plannerStore.change((db) => confirmImport(db, preview));
      const warnings = preview.warningCount;
      const note = warnings ? ` with ${plural(warnings, "reviewed warning")}` : "";
      notify(`Saved ${plural(count, "row")}${note}.`);
    } catch (error) {
      notifyError(error);
      return;
    }
    if (target === "student") {
      navigate("builder");
    } else {
      setReview(null);
      setTarget("student");
    }
  };

  return (
    <StaffLayout
      active="imports"
      title="Bring in your data"
      subtitle="Import students or seminars, check what we found, then save it."
      actions={
        <>
          <Button
            kind="primary"
            icon={mdiCheck}
            disabled={!preview || preview.errorCount > 0 || preview.readyCount === 0}
            onClick={confirm}
          >
            {preview ? `Confirm ${plural(preview.readyCount, "row")}` : "Confirm rows"}
          </Button>
          <ButtonLink to="overview">Cancel import</ButtonLink>
        </>
      }
    >
      <Steps current={review ? 2 : 1} />
      <div class="import-layout">
        <div class="stack">
          <SourcePanel
            target={target}
            hasSeminars={hasSeminars}
            onTarget={(next) => {
              setTarget(next);
              setReview(null);
            }}
            onReview={setReview}
          />
          <ReviewPanel target={target} preview={preview} />
        </div>
        <ImportSummary target={target} review={review} />
      </div>
    </StaffLayout>
  );
}
