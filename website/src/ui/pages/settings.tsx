import { mdiContentSave, mdiDelete, mdiDownload, mdiKey } from "@mdi/js";
import { useState } from "preact/hooks";
import { getPlannerDetails, savePlannerDetails } from "../../database/repository";
import { MIN_PASSWORD_LENGTH } from "../../domain/rules";
import { errorMessage } from "../../domain/text";
import { checkPlannerDetails } from "../../domain/validation";
import { plannerStore } from "../../storage/planner-store";
import { Button } from "../components/button";
import { DeleteDialog } from "../components/delete-dialog";
import { Field, PasswordField } from "../components/fields";
import { Message } from "../components/message";
import { StaffLayout } from "../components/staff-layout";
import { notify, notifyError } from "../components/toasts";
import { downloadFile } from "../download";
import { ROUTES } from "../router";

function DetailsForm() {
  const [details, setDetails] = useState(() => getPlannerDetails(plannerStore.db));
  const [error, setError] = useState("");
  const change = (changes: Partial<typeof details>) => setDetails({ ...details, ...changes });

  const save = (event: Event) => {
    event.preventDefault();
    const { value, errors } = checkPlannerDetails(details);
    setError(errors.join(" "));
    if (!value) return;
    try {
      plannerStore.change((db) => savePlannerDetails(db, value));
      setDetails(value);
      notify("Settings saved.");
    } catch (problem) {
      setError(errorMessage(problem));
    }
  };

  return (
    <form class="panel" onSubmit={save}>
      <h2>School and event</h2>
      <p class="hint">Shown in the planner and printed on every PDF.</p>
      <div class="form-grid">
        <Field label="School name">
          <input
            value={details.schoolName}
            onInput={(event) => change({ schoolName: event.currentTarget.value })}
          />
        </Field>
        <Field label="Event name">
          <input
            value={details.eventName}
            onInput={(event) => change({ eventName: event.currentTarget.value })}
          />
        </Field>
        <Field
          label="Email domain (optional)"
          hint="The student form then accepts only these addresses. Example: doversherborn.org"
        >
          <input
            value={details.emailDomain}
            onInput={(event) => change({ emailDomain: event.currentTarget.value })}
          />
        </Field>
        <Field
          label="Responses close (optional)"
          hint="Shown beside the student form. Example: Friday at 3:00 PM"
        >
          <input
            value={details.responsesClose}
            onInput={(event) => change({ responsesClose: event.currentTarget.value })}
          />
        </Field>
      </div>
      {error && <Message kind="error">{error}</Message>}
      <Button type="submit" kind="primary" class="start" icon={mdiContentSave}>
        Save settings
      </Button>
    </form>
  );
}

function StoragePanel() {
  const { isSavedOnDevice, hasUnsavedWork } = plannerStore;
  const [isBusy, setBusy] = useState(false);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };
  const toggle = () =>
    run(async () => {
      if (isSavedOnDevice) {
        await plannerStore.stopSavingOnDevice();
        notify("The copy on this computer was erased. The planner is now only in this tab.");
      } else {
        await plannerStore.saveOnDevice();
        notify("The planner is saved on this computer, encrypted with your password.");
      }
    });
  const download = () =>
    run(async () => {
      const { filename, bytes } = await plannerStore.makeBackup();
      downloadFile(filename, bytes, "application/octet-stream");
      notify("Backup downloaded. It opens with your current password.");
    });

  return (
    <section class="panel">
      <h2>Where your data is kept</h2>
      <label class="choice">
        <input type="checkbox" checked={isSavedOnDevice} disabled={isBusy} onChange={toggle} />
        <span>
          <strong>Save on this computer</strong>
          <span class="hint">
            {isSavedOnDevice
              ? "Every change is saved in this browser, encrypted with your password."
              : "Off. Closing this tab erases the planner."}
          </span>
        </span>
      </label>
      <p class="hint">
        Clearing this browser's data also clears the saved planner, and Safari may clear it after
        seven days without a visit. Download a backup after every important change.
      </p>
      {hasUnsavedWork && <Message kind="warning">Some changes are only in this tab.</Message>}
      <Button class="start" icon={mdiDownload} disabled={isBusy} onClick={download}>
        Download encrypted backup
      </Button>
    </section>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const change = async (event: Event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await plannerStore.changePassword(current, next);
      setCurrent("");
      setNext("");
      notify("Password changed. Older backups still open with the old one.");
    } catch (problem) {
      setError(errorMessage(problem));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="panel" onSubmit={change}>
      <h2>Change password</h2>
      <PasswordField label="Current password" value={current} onInput={setCurrent} />
      <PasswordField
        label="New password"
        isNew
        value={next}
        onInput={setNext}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters. It cannot be recovered, so write it down.`}
      />
      {error && <Message kind="error">{error}</Message>}
      <Button type="submit" class="start" icon={mdiKey} isBusy={isBusy}>
        Change password
      </Button>
    </form>
  );
}

function DemoPanel() {
  return (
    <section class="panel">
      <h2>This is the demo</h2>
      <p class="hint">
        Every name here is made up, and nothing you do is saved. Close the demo to set up your own
        planner.
      </p>
      <Button kind="primary" class="start" onClick={() => plannerStore.closeDemo()}>
        Close the demo
      </Button>
    </section>
  );
}

export function SettingsPage() {
  const [isDeleting, setDeleting] = useState(false);
  return (
    <StaffLayout
      active="settings"
      title="Settings"
      subtitle="Change your school's details, and decide where its data is kept."
    >
      <DetailsForm />
      {plannerStore.isDemo ? (
        <DemoPanel />
      ) : (
        <>
          <div class="two-column">
            <StoragePanel />
            <PasswordForm />
          </div>
          <section class="panel">
            <h2>Delete everything</h2>
            <p class="hint">
              When Seminar Day is over, erase the student data. See{" "}
              <a href={ROUTES.privacy}>how this site treats data</a>.
            </p>
            <Button kind="danger" class="start" icon={mdiDelete} onClick={() => setDeleting(true)}>
              Delete everything
            </Button>
          </section>
        </>
      )}
      {isDeleting && <DeleteDialog onClose={() => setDeleting(false)} />}
    </StaffLayout>
  );
}
