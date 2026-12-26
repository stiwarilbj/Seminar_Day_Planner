import { render } from "preact";
import { plannerStore } from "./storage/planner-store";
import { App } from "./ui/app";
import { notifyError } from "./ui/components/toasts";
import "./ui/styles.css";

const root = document.getElementById("app") as HTMLElement;

if (window.top === window.self) {
  window.addEventListener("unhandledrejection", (event) => notifyError(event.reason));
  render(<App />, root);
  void plannerStore.start();
} else {
  // Another site could put this page in a frame and trick staff into clicking it.
  root.textContent = "Open the Seminar Day Planner in its own tab.";
}

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  // Keeps the planner working without a connection. The page also works when this fails.
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => undefined);
  });
}
