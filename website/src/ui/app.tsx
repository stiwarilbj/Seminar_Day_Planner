import { Component, type ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import { plannerStore } from "../storage/planner-store";
import { Button } from "./components/button";
import { notifyError, Toasts } from "./components/toasts";
import { downloadFile } from "./download";
import { BuilderPage } from "./pages/builder";
import { ImportsPage } from "./pages/imports";
import { OverviewPage } from "./pages/overview";
import { PrivacyPage } from "./pages/privacy";
import { ResultsPage } from "./pages/results";
import { SeminarsPage } from "./pages/seminars";
import { SettingsPage } from "./pages/settings";
import { SignInPage } from "./pages/sign-in";
import { StartPage } from "./pages/start";
import { SubmitPage } from "./pages/submit";
import { usePlanner } from "./planner-hooks";
import { type RouteName, useRoute } from "./router";

const STAFF_PAGES = {
  start: OverviewPage,
  overview: OverviewPage,
  imports: ImportsPage,
  seminars: SeminarsPage,
  builder: BuilderPage,
  results: ResultsPage,
  settings: SettingsPage,
};

function Page({ route }: { route: RouteName }) {
  const { phase } = plannerStore;
  if (route === "privacy") return <PrivacyPage />;
  if (phase === "loading") return null;
  if (route === "submit") return <SubmitPage />;
  if (phase === "none") return <StartPage />;
  if (phase === "saved" || phase === "locked") return <SignInPage />;
  const StaffPage = STAFF_PAGES[route];
  return <StaffPage />;
}

/** If a page breaks, the planner in memory must not be lost with it. */
class ErrorBoundary extends Component<{ children: ComponentChildren }, { hasFailed: boolean }> {
  override state = { hasFailed: false };

  static override getDerivedStateFromError() {
    return { hasFailed: true };
  }

  #download = async () => {
    try {
      const { filename, bytes } = await plannerStore.makeBackup();
      downloadFile(filename, bytes, "application/octet-stream");
    } catch (error) {
      notifyError(error);
    }
  };

  override render() {
    if (!this.state.hasFailed) return this.props.children;
    return (
      <main class="centered">
        <div class="surface card">
          <h1 class="page-title">This page stopped working</h1>
          <p>
            Your data is still in this tab. Download a backup first if you have changes that are not
            saved, then reload.
          </p>
          <div class="actions">
            {plannerStore.hasUnsavedWork && (
              <Button onClick={this.#download}>Download encrypted backup</Button>
            )}
            <Button kind="primary" onClick={() => location.reload()}>
              Reload
            </Button>
          </div>
        </div>
      </main>
    );
  }
}

export function App() {
  const route = useRoute();
  const planner = usePlanner();

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (planner.hasUnsavedWork) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [planner]);

  return (
    <>
      <ErrorBoundary>
        <Page route={route} />
      </ErrorBoundary>
      <Toasts />
    </>
  );
}
