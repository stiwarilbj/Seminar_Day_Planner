import { mdiLogin } from "@mdi/js";
import { useState } from "preact/hooks";
import { DEMO_PASSWORD } from "../../domain/rules";
import { errorMessage } from "../../domain/text";
import { plannerStore } from "../../storage/planner-store";
import { Button } from "../components/button";
import { DeleteDialog } from "../components/delete-dialog";
import { PasswordField } from "../components/fields";
import { Message } from "../components/message";
import { PageTitle } from "../components/page-title";
import { PublicLayout } from "../components/public-layout";
import { currentRoute, navigate, ROUTES } from "../router";

export function SignInPage() {
  const { isDemo, phase } = plannerStore;
  const [password, setPassword] = useState("");
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [isDeleting, setDeleting] = useState(false);

  const signIn = async (event: Event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await plannerStore.signIn(password);
      if (currentRoute() === "start") navigate("overview");
    } catch (problem) {
      setError(errorMessage(problem));
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div class="centered">
        <form class="surface card" onSubmit={signIn}>
          <div>
            <PageTitle>Staff sign in</PageTitle>
            <p class="page-subtitle">
              Use the planner password to open imports, scheduling, and results.
            </p>
          </div>
          <PasswordField
            label="Password"
            value={password}
            onInput={setPassword}
            hint={isDemo ? `The demo password is ${DEMO_PASSWORD}` : undefined}
          />
          {error && <Message kind="error">{error}</Message>}
          <Button type="submit" kind="primary" icon={mdiLogin} isBusy={isBusy}>
            Sign in
          </Button>
          {/* A student at a shared computer must not be able to erase an open planner. */}
          {phase === "locked" ? (
            <a class="center" href={ROUTES.submit}>
              Back to the student form
            </a>
          ) : (
            <p class="hint">
              Forgot it? A password cannot be recovered. You can{" "}
              <button type="button" class="link-button" onClick={() => setDeleting(true)}>
                delete the saved planner
              </button>{" "}
              and start again, or open a backup.
            </p>
          )}
        </form>
      </div>
      {isDeleting && <DeleteDialog onClose={() => setDeleting(false)} />}
    </PublicLayout>
  );
}
