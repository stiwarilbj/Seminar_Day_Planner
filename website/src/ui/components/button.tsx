import { mdiLoading } from "@mdi/js";
import type { ComponentChildren } from "preact";
import { ROUTES, type RouteName } from "../router";
import { Icon } from "./icon";

type Kind = "primary" | "secondary" | "quiet" | "danger";

interface Appearance {
  kind?: Kind;
  icon?: string;
  class?: string;
  children: ComponentChildren;
}

export function Button({
  kind = "secondary",
  icon,
  class: className = "",
  children,
  type = "button",
  disabled = false,
  isBusy = false,
  onClick,
}: Appearance & {
  type?: "button" | "submit";
  disabled?: boolean;
  isBusy?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      class={`button ${kind} ${className}`}
      disabled={disabled || isBusy}
      aria-busy={isBusy}
      onClick={onClick}
    >
      {isBusy ? (
        <Icon path={mdiLoading} size={18} class="spinning" />
      ) : (
        icon && <Icon path={icon} size={18} />
      )}
      {children}
    </button>
  );
}

/** Looks like a button and opens another page. */
export function ButtonLink({
  kind = "secondary",
  icon,
  class: className = "",
  children,
  to,
}: Appearance & { to: RouteName }) {
  return (
    <a class={`button ${kind} ${className}`} href={ROUTES[to]}>
      {icon && <Icon path={icon} size={18} />}
      {children}
    </a>
  );
}
