import { mdiCalendarAccount } from "@mdi/js";
import type { ComponentChildren } from "preact";
import { ROUTES } from "../router";
import { Icon } from "./icon";

export function Brand() {
  return (
    <div class="brand">
      <Icon path={mdiCalendarAccount} size={29} />
      <span>Seminar Day Planner</span>
    </div>
  );
}

/** A button, because the part after "#" in a link is the page address here. */
export function SkipLink() {
  return (
    <button
      type="button"
      class="skip-link"
      onClick={() => document.getElementById("main")?.focus()}
    >
      Skip to the page
    </button>
  );
}

/** The frame around every page that is not for staff. */
export function PublicLayout({
  links,
  children,
}: {
  links?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <>
      <SkipLink />
      <header class="public-header">
        <Brand />
        <nav aria-label="Site">
          {links}
          <a href={ROUTES.privacy}>Privacy</a>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
    </>
  );
}
