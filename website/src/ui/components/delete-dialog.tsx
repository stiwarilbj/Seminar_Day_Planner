import { mdiDelete } from "@mdi/js";
import { useState } from "preact/hooks";
import { errorMessage } from "../../domain/text";
import { plannerStore } from "../../storage/planner-store";
import { navigate } from "../router";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { Field } from "./fields";
import { Message } from "./message";
import { notify } from "./toasts";

const WORD = "delete";

export function DeleteDialog({ onClose }: { onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");

  const remove = async (event: Event) => {
    event.preventDefault();
    try {
      await plannerStore.deleteEverything();
      navigate("start");
      notify("Everything was deleted from this computer.");
    } catch (problem) {
      setError(errorMessage(problem));
    }
  };

  return (
    <Dialog title="Delete everything?" onClose={onClose}>
      <form onSubmit={remove}>
        <p>
          This erases every student, seminar, and schedule in this planner, including the copy saved
          on this computer. It cannot be undone. Files you downloaded are not affected.
        </p>
        <Field label={`Type "${WORD}" to confirm`}>
          <input
            autocomplete="off"
            value={typed}
            onInput={(event) => setTyped(event.currentTarget.value)}
          />
        </Field>
        {error && <Message kind="error">{error}</Message>}
        <div class="actions end">
          <Button kind="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            kind="danger"
            icon={mdiDelete}
            disabled={typed.trim().toLowerCase() !== WORD}
          >
            Delete everything
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
