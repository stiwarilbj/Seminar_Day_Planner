import { mdiFolderOpenOutline, mdiPlayCircleOutline, mdiRocketLaunchOutline } from "@mdi/js";
import { useState } from "preact/hooks";
import { fillWithDemo } from "../../demo";
import { DEFAULT_EVENT, MIN_PASSWORD_LENGTH } from "../../domain/rules";
import { errorMessage } from "../../domain/text";
import { PlannerError } from "../../domain/types";
import { checkPlannerDetails } from "../../domain/validation";
import { plannerStore } from "../../storage/planner-store";
import { Button } from "../components/button";
import { Dialog } from "../components/dialog";
import { Field, PasswordField } from "../components/fields";
import { Message } from "../components/message";
import { PageTitle } from "../components/page-title";
import { PublicLayout } from "../components/public-layout";
import { notifyError } from "../components/toasts";
import { navigate, ROUTES } from "../router";

function SetupForm() {
  const [schoolName, setSchoolName] = useState("");
  const [eventName, setEventName] = useState(DEFAULT_EVENT);
  const [password, setPassword] = useState("");
  const [isSaved, setSaved] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const create = async (event: Event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { value, errors } = checkPlannerDetails({ schoolName, eventName });
      if (!value) throw new PlannerError(errors.join(" "));
      await plannerStore.create(value, password, isSaved);
      navigate("overview");
    } catch (problem) {
      setError(errorMessage(problem));
      setBusy(false);
    }
  };

  return (
    <form class="surface card" onSubmit={create}>
      <h2>Set up your planner</h2>
      <Field label="School name">
        <input
          required
          maxLength={160}
          autocomplete="organization"
          value={schoolName}
          onInput={(event) => setSchoolName(event.currentTarget.value)}
        />
      </Field>
      <Field label="Event name">
        <input
          required
          maxLength={120}
          autocomplete="off"
          value={eventName}
          onInput={(event) => setEventName(event.currentTarget.value)}
        />
      </Field>
      <PasswordField
        label="Staff password"
        isNew
        value={password}
        onInput={setPassword}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters. It cannot be recovered, so write it down.`}
      />
      <label class="choice">
        <input
          type="checkbox"
          checked={isSaved}
          onChange={(event) => setSaved(event.currentTarget.checked)}
        />
        <span>
          <strong>Save on this computer</strong>
          <span class="hint">
            Encrypted with your password. Leave this off on a shared computer: everything is then
            erased when you close the tab.
          </span>
        </span>
      </label>
      {error && <Message kind="error">{error}</Message>}
      <Button type="submit" kind="primary" icon={mdiRocketLaunchOutline} isBusy={isBusy}>
        Create planner
      </Button>
    </form>
  );
}

function BackupDialog({ onClose }: { onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const open = async (event: Event) => {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      await plannerStore.openBackup(new Uint8Array(await file.arrayBuffer()), password);
      navigate("overview");
    } catch (problem) {
      setError(errorMessage(problem));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Open a backup" onClose={onClose}>
      <form onSubmit={open}>
        <Field label="Backup file (.sdplanner)">
          <input
            type="file"
            required
            onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)}
          />
        </Field>
        <PasswordField label="Password it was saved with" value={password} onInput={setPassword} />
        {error && <Message kind="error">{error}</Message>}
        <div class="actions end">
          <Button kind="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" kind="primary" icon={mdiFolderOpenOutline} isBusy={isBusy}>
            Open backup
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function StartPage() {
  const [isOpeningDemo, setOpeningDemo] = useState(false);
  const [isOpeningBackup, setOpeningBackup] = useState(false);

  const openDemo = async () => {
    setOpeningDemo(true);
    try {
      await plannerStore.openDemo(fillWithDemo);
      navigate("overview");
    } catch (error) {
      notifyError(error);
      setOpeningDemo(false);
    }
  };

  return (
    <PublicLayout>
      <div class="start-page">
        <div class="start-intro">
          <PageTitle>Plan a fair Seminar Day</PageTitle>
          <p class="lead">
            Students rank the seminars they want. The planner gives each student three seminars and
            one lunch, fits everyone into the rooms, and makes the PDFs.
          </p>
          <div class="actions">
            <Button
              kind="primary"
              icon={mdiPlayCircleOutline}
              isBusy={isOpeningDemo}
              onClick={openDemo}
            >
              Try the demo
            </Button>
            <Button icon={mdiFolderOpenOutline} onClick={() => setOpeningBackup(true)}>
              Open a backup
            </Button>
          </div>
          <p class="hint">The demo has 248 fictional students. Nothing in it is saved.</p>
          <div class="privacy-note">
            <h2>Student data stays with you</h2>
            <p>
              Everything runs inside this browser tab. This site has no server, no accounts, and no
              tracking, so student names and choices are never sent anywhere.{" "}
              <a href={ROUTES.privacy}>How that works</a>
            </p>
          </div>
        </div>
        <SetupForm />
      </div>
      {isOpeningBackup && <BackupDialog onClose={() => setOpeningBackup(false)} />}
    </PublicLayout>
  );
}
