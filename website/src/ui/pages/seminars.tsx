import { mdiContentSave, mdiDelete, mdiPencil, mdiPlus } from "@mdi/js";
import { useState } from "preact/hooks";
import { getLatestRun, listSeminars, removeSeminar, saveSeminar } from "../../database/repository";
import { PERIODS } from "../../domain/rules";
import { errorMessage } from "../../domain/text";
import { PlannerError, type Seminar } from "../../domain/types";
import { checkSeminar } from "../../domain/validation";
import { plannerStore } from "../../storage/planner-store";
import { Button } from "../components/button";
import { DataTable } from "../components/data-table";
import { Dialog } from "../components/dialog";
import { Field, SearchField } from "../components/fields";
import { Message } from "../components/message";
import { StaffLayout } from "../components/staff-layout";
import { notify, notifyError } from "../components/toasts";
import { usePlannerData } from "../planner-hooks";
import { SEMINAR_COLUMNS, seminarRow } from "../seminar-table";

/** Make a change, then say what it means for a schedule that already exists. */
function changeSeminars(message: string, work: Parameters<typeof plannerStore.change>[0]): void {
  const before = getLatestRun(plannerStore.db);
  plannerStore.change(work);
  let note = "";
  if (before && getLatestRun(plannerStore.db)?.id !== before.id) {
    note = " The last schedule used a period you removed, so it was deleted. Generate a new one.";
  } else if (before) {
    note = " Generate the schedule again to use this change.";
  }
  notify(message + note);
}

function SeminarDialog({ seminar, onClose }: { seminar: Seminar | null; onClose: () => void }) {
  const [title, setTitle] = useState(seminar?.title ?? "");
  const [presenter, setPresenter] = useState(seminar?.presenter ?? "");
  const [room, setRoom] = useState(seminar?.room ?? "");
  const [capacity, setCapacity] = useState(String(seminar?.capacity ?? 18));
  const [periods, setPeriods] = useState<number[]>(seminar?.periods ?? [...PERIODS]);
  const [description, setDescription] = useState(seminar?.description ?? "");
  const [error, setError] = useState("");

  const save = (event: Event) => {
    event.preventDefault();
    try {
      const draft = { title, presenter, room, capacity, periods, description };
      const { value, errors } = checkSeminar(draft);
      if (!value) throw new PlannerError(errors.join(" "));
      changeSeminars("Seminar saved.", (db) => saveSeminar(db, value, seminar?.id));
      onClose();
    } catch (problem) {
      setError(errorMessage(problem));
    }
  };

  return (
    <Dialog title={seminar ? "Edit seminar" : "Add seminar"} isWide onClose={onClose}>
      <form onSubmit={save}>
        <div class="form-grid">
          <Field label="Seminar title" class="full">
            <input value={title} onInput={(event) => setTitle(event.currentTarget.value)} />
          </Field>
          <Field label="Presenter">
            <input value={presenter} onInput={(event) => setPresenter(event.currentTarget.value)} />
          </Field>
          <Field label="Room">
            <input value={room} onInput={(event) => setRoom(event.currentTarget.value)} />
          </Field>
          <Field label="Capacity">
            <input
              type="number"
              min={1}
              max={500}
              value={capacity}
              onInput={(event) => setCapacity(event.currentTarget.value)}
            />
          </Field>
          <fieldset class="field">
            <legend class="field-label">Periods offered</legend>
            <div class="period-choices">
              {PERIODS.map((period) => (
                <label key={period}>
                  <input
                    type="checkbox"
                    checked={periods.includes(period)}
                    onChange={(event) =>
                      setPeriods(
                        event.currentTarget.checked
                          ? [...periods, period]
                          : periods.filter((item) => item !== period),
                      )
                    }
                  />
                  {period}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Short description" class="full">
            <textarea
              rows={2}
              value={description}
              onInput={(event) => setDescription(event.currentTarget.value)}
            />
          </Field>
        </div>
        {error && <Message kind="error">{error}</Message>}
        <div class="actions end">
          <Button kind="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" kind="primary" icon={mdiContentSave}>
            Save seminar
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function RemoveDialog({ seminar, onClose }: { seminar: Seminar; onClose: () => void }) {
  const remove = () => {
    try {
      changeSeminars(`Removed ${seminar.title}.`, (db) => removeSeminar(db, seminar.id));
    } catch (error) {
      notifyError(error);
    }
    onClose();
  };
  return (
    <Dialog title={`Remove ${seminar.title}?`} onClose={onClose}>
      <p>It leaves the student form and new schedules. Import it again to bring it back.</p>
      <div class="actions end">
        <Button kind="quiet" onClick={onClose}>
          Cancel
        </Button>
        <Button kind="danger" icon={mdiDelete} onClick={remove}>
          Remove seminar
        </Button>
      </div>
    </Dialog>
  );
}

export function SeminarsPage() {
  const seminars = usePlannerData(listSeminars);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [openDialog, setOpenDialog] = useState<"add" | "edit" | "remove" | null>(null);
  const selected = seminars.find((seminar) => seminar.id === selectedId) ?? null;

  const openForSelected = (dialog: "edit" | "remove") => {
    if (selected) setOpenDialog(dialog);
    else notify("Select a seminar row first.", "error");
  };
  const close = () => setOpenDialog(null);

  return (
    <StaffLayout
      active="seminars"
      title="Seminars"
      subtitle="Set presenters, rooms, capacity, and the periods each session is offered."
      actions={
        <>
          <Button icon={mdiDelete} onClick={() => openForSelected("remove")}>
            Remove selected
          </Button>
          <Button icon={mdiPencil} onClick={() => openForSelected("edit")}>
            Edit selected
          </Button>
          <Button kind="primary" icon={mdiPlus} onClick={() => setOpenDialog("add")}>
            Add seminar
          </Button>
        </>
      }
    >
      <section class="panel flush">
        <header class="panel-header">
          <div>
            <h2>Seminar offerings</h2>
            <span class="hint">{seminars.length} active seminars</span>
          </div>
          <SearchField label="Search seminars" value={search} onInput={setSearch} />
        </header>
        <DataTable
          label="Seminar offerings"
          columns={SEMINAR_COLUMNS}
          rows={seminars.map(seminarRow)}
          search={search}
          emptyText={
            seminars.length > 0 ? "No seminars match." : "No seminars yet. Add or import one."
          }
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      </section>
      {openDialog === "add" && <SeminarDialog seminar={null} onClose={close} />}
      {openDialog === "edit" && selected && <SeminarDialog seminar={selected} onClose={close} />}
      {openDialog === "remove" && selected && <RemoveDialog seminar={selected} onClose={close} />}
    </StaffLayout>
  );
}
