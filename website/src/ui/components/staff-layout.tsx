import {
  mdiBookOpenVariant,
  mdiCalendarMonth,
  mdiChartBar,
  mdiCloudUpload,
  mdiCog,
  mdiHome,
  mdiLogout,
  mdiMenu,
} from "@mdi/js";
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { getPlannerDetails } from "../../database/repository";
import { plannerStore } from "../../storage/planner-store";
import { usePlannerData } from "../planner-hooks";
import { ROUTES, type RouteName } from "../router";
import { Button, ButtonLink } from "./button";
import { Icon } from "./icon";
import { Message } from "./message";
import { PageTitle } from "./page-title";
import { Brand, SkipLink } from "./public-layout";

const NAVIGATION: { route: RouteName; label: string; icon: string }[] = [
  { route: "overview", label: "Overview", icon: mdiHome },
  { route: "imports", label: "Data imports", icon: mdiCloudUpload },
  { route: "seminars", label: "Seminars", icon: mdiBookOpenVariant },
  { route: "builder", label: "Schedule builder", icon: mdiCalendarMonth },
  { route: "results", label: "Results", icon: mdiChartBar },
  { route: "settings", label: "Settings", icon: mdiCog },
];

const SAVE_TEXT = {
  off: "Kept only in this tab",
  saving: "Saving...",
  saved: "Saved on this computer",
  failed: "Not saved",
};

function SaveFailure() {
  return (
    <div class="banner">
      <Message kind="error">
        The last change could not be saved on this computer. Keep this tab open and download a
        backup.
      </Message>
      <Button onClick={() => void plannerStore.save()}>Try again</Button>
      <ButtonLink to="settings">Open settings</ButtonLink>
    </div>
  );
}

export function StaffLayout({
  active,
  title,
  subtitle,
  actions,
  children,
}: {
  active: RouteName;
  title: string;
  subtitle: string;
  actions?: ComponentChildren;
  children: ComponentChildren;
}) {
  const { schoolName } = usePlannerData(getPlannerDetails);
  const [isMenuOpen, setMenuOpen] = useState(false);
  return (
    <div class="staff">
      <SkipLink />
      <div class={`sidebar ${isMenuOpen ? "open" : ""}`}>
        <header class="sidebar-top">
          <Brand />
          <button
            type="button"
            class="icon-button menu-button"
            aria-label="Menu"
            aria-expanded={isMenuOpen}
            onClick={() => setMenuOpen(!isMenuOpen)}
          >
            <Icon path={mdiMenu} size={26} />
          </button>
        </header>
        <nav aria-label="Staff pages">
          {NAVIGATION.map((item) => (
            <a
              key={item.route}
              href={ROUTES[item.route]}
              aria-current={item.route === active ? "page" : undefined}
            >
              <Icon path={item.icon} size={22} />
              {item.label}
            </a>
          ))}
        </nav>
        <footer>
          <strong>{schoolName}</strong>
          <span class="hint">
            {plannerStore.isDemo
              ? "Demo: fictional data, never saved"
              : SAVE_TEXT[plannerStore.saveState]}
          </span>
          {plannerStore.isDemo && (
            <button type="button" class="link-button" onClick={() => plannerStore.closeDemo()}>
              Close the demo
            </button>
          )}
          <div class="profile">
            <span class="avatar" aria-hidden="true">
              SD
            </span>
            <div>
              <strong>Seminar Day team</strong>
              <span class="hint">Staff workspace</span>
            </div>
            <button
              type="button"
              class="icon-button"
              aria-label="Sign out"
              title="Sign out"
              onClick={() => plannerStore.lock()}
            >
              <Icon path={mdiLogout} size={22} />
            </button>
          </div>
        </footer>
      </div>
      <main id="main" tabIndex={-1}>
        <header class="page-header">
          <div>
            <PageTitle>{title}</PageTitle>
            <p class="page-subtitle">{subtitle}</p>
          </div>
          {actions && <div class="actions">{actions}</div>}
        </header>
        {plannerStore.saveState === "failed" && <SaveFailure />}
        {children}
      </main>
    </div>
  );
}
