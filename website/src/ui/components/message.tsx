import { mdiAlertCircleOutline, mdiAlertOutline, mdiCheckCircle } from "@mdi/js";
import type { ComponentChildren } from "preact";
import { Icon } from "./icon";

const ICONS = { ok: mdiCheckCircle, warning: mdiAlertOutline, error: mdiAlertCircleOutline };

/** One line of feedback with a matching icon. */
export function Message({
  kind,
  children,
}: {
  kind: keyof typeof ICONS;
  children: ComponentChildren;
}) {
  return (
    <p class={`message ${kind}`} role={kind === "error" ? "alert" : undefined}>
      <Icon path={ICONS[kind]} size={18} />
      <span>{children}</span>
    </p>
  );
}
