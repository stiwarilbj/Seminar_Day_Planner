import { mdiAlertCircle, mdiCheckCircle, mdiClose, mdiLoading } from "@mdi/js";
import { useLayoutEffect, useState } from "preact/hooks";
import { errorMessage } from "../../domain/text";
import { Icon } from "./icon";

type Kind = "success" | "error" | "busy";
interface Toast {
  id: number;
  kind: Kind;
  text: string;
}

const ICONS = { success: mdiCheckCircle, error: mdiAlertCircle, busy: mdiLoading };
const VISIBLE_MS = { success: 5000, error: 12_000 };

let toasts: Toast[] = [];
let nextId = 1;
let redraw: (() => void) | null = null;

function update(next: Toast[]): void {
  toasts = next;
  redraw?.();
}

/** Show a short message. Returns a function that removes it, needed only for "busy". */
export function notify(text: string, kind: Kind = "success"): () => void {
  const id = nextId++;
  const dismiss = () => update(toasts.filter((toast) => toast.id !== id));
  update([...toasts, { id, kind, text }]);
  if (kind !== "busy") setTimeout(dismiss, VISIBLE_MS[kind]);
  return dismiss;
}

export function notifyError(error: unknown): void {
  notify(errorMessage(error), "error");
}

export function Toasts() {
  const [, setCount] = useState(0);
  useLayoutEffect(() => {
    redraw = () => setCount((count) => count + 1);
    return () => {
      redraw = null;
    };
  }, []);
  return (
    <div class="toasts" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} class={`toast ${toast.kind}`}>
          <Icon
            path={ICONS[toast.kind]}
            size={22}
            class={toast.kind === "busy" ? "spinning" : ""}
          />
          <p>{toast.text}</p>
          {toast.kind !== "busy" && (
            <button
              type="button"
              class="icon-button"
              aria-label="Dismiss"
              onClick={() => update(toasts.filter((item) => item.id !== toast.id))}
            >
              <Icon path={mdiClose} size={18} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
