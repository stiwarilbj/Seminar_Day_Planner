import {
  mdiBookOpenVariant,
  mdiCalendarClock,
  mdiCalendarMonth,
  mdiChevronDown,
  mdiChevronUp,
  mdiHelpCircleOutline,
  mdiLock,
  mdiScaleBalance,
} from "@mdi/js";
import { useEffect, useState } from "preact/hooks";
import { getPlannerDetails, listSeminars, saveStudent } from "../../database/repository";
import { FORM_CHOICES, GRADES } from "../../domain/rules";
import { errorMessage, plural } from "../../domain/text";
import { PlannerError, type Seminar } from "../../domain/types";
import { checkStudent, isEmail } from "../../domain/validation";
import { plannerStore } from "../../storage/planner-store";
import { Button } from "../components/button";
import { Field, Segmented } from "../components/fields";
import { Icon } from "../components/icon";
import { Message } from "../components/message";
import { PageTitle } from "../components/page-title";
import { PublicLayout } from "../components/public-layout";
import { notify } from "../components/toasts";
import { usePlannerData } from "../planner-hooks";
import { ROUTES } from "../router";

const STEPS = [
  {
    icon: mdiBookOpenVariant,
    title: "Pick six sessions",
    text: "Choose six different seminars and rank them from 1st to 6th.",
  },
  {
    icon: mdiScaleBalance,
    title: "We balance choices and space",
    text: "We look at everyone’s choices and class sizes to build the fairest schedule possible.",
  },
  {
    icon: mdiCalendarMonth,
    title: "Staff share your final schedule",
    text: "You’ll see your Seminar Day schedule before the event so you know where to be.",
  },
];

interface Answers {
  fullName: string;
  email: string;
  grade: number | null;
  /** Seminar titles. Empty text means nothing is chosen yet. */
  choices: string[];
  isConfirmed: boolean;
}

const EMPTY: Answers = {
  fullName: "",
  email: "",
  grade: null,
  choices: Array<string>(FORM_CHOICES).fill(""),
  isConfirmed: false,
};

/** What still has to be filled in before the form can be sent. */
function findMissing(answers: Answers, emailDomain: string): string[] {
  const missing: string[] = [];
  const email = answers.email.trim().toLowerCase();
  const openChoices = answers.choices.filter((choice) => !choice).length;
  if (!answers.fullName.trim()) missing.push("your name");
  if (!isEmail(email) || (emailDomain && !email.endsWith(`@${emailDomain}`))) {
    missing.push("your school email");
  }
  if (answers.grade === null) missing.push("your grade");
  if (openChoices > 0) missing.push(plural(openChoices, "choice"));
  if (!answers.isConfirmed) missing.push("the confirmation");
  return missing;
}

function ChoiceRow({
  index,
  seminars,
  choices,
  onChange,
}: {
  index: number;
  seminars: Seminar[];
  choices: string[];
  onChange: (choices: string[]) => void;
}) {
  const choose = (title: string) => onChange(choices.with(index, title));
  const move = (offset: number) => {
    const target = index + offset;
    onChange(choices.with(index, choices[target] as string).with(target, choices[index] as string));
  };
  return (
    <li class="choice-row">
      <span class="choice-number" aria-hidden="true">
        {index + 1}
      </span>
      <select
        aria-label={`Choice ${index + 1}`}
        value={choices[index]}
        onChange={(event) => choose(event.currentTarget.value)}
      >
        <option value="">Choose a seminar</option>
        {seminars.map((seminar) => (
          <option key={seminar.id} value={seminar.title}>
            {seminar.title} | {seminar.presenter} | Periods {seminar.periods.join(", ")}
          </option>
        ))}
      </select>
      <button
        type="button"
        class="icon-button bordered"
        aria-label={`Move choice ${index + 1} up`}
        disabled={index === 0}
        onClick={() => move(-1)}
      >
        <Icon path={mdiChevronUp} />
      </button>
      <button
        type="button"
        class="icon-button bordered"
        aria-label={`Move choice ${index + 1} down`}
        disabled={index === choices.length - 1}
        onClick={() => move(1)}
      >
        <Icon path={mdiChevronDown} />
      </button>
    </li>
  );
}

function PreferenceForm({ seminars, emailDomain }: { seminars: Seminar[]; emailDomain: string }) {
  const [answers, setAnswers] = useState(EMPTY);
  const [error, setError] = useState("");
  const change = (changes: Partial<Answers>) => setAnswers({ ...answers, ...changes });

  const chosen = answers.choices.filter(Boolean);
  const hasRepeat = new Set(chosen).size !== chosen.length;
  const missing = findMissing(answers, emailDomain);

  const clear = () => {
    setAnswers(EMPTY);
    setError("");
  };
  const submit = (event: Event) => {
    event.preventDefault();
    try {
      const { fullName, email, grade, choices } = answers;
      const { value, errors } = checkStudent({ fullName, email, grade, preferences: choices });
      if (!value) throw new PlannerError(errors.join(" "));
      plannerStore.change((db) => saveStudent(db, value));
      clear();
      notify("Your preferences are saved. You’re all set!");
    } catch (problem) {
      setError(errorMessage(problem));
    }
  };

  // Browsers must not remember one student's details for the next student at this computer.
  return (
    <form class="surface accent" autocomplete="off" onSubmit={submit}>
      <section>
        <h2>About you</h2>
        <div class="about-grid">
          <Field label="Full name (required)">
            <input
              autocomplete="off"
              maxLength={120}
              placeholder="Maya Anderson"
              value={answers.fullName}
              onInput={(event) => change({ fullName: event.currentTarget.value })}
            />
          </Field>
          <Field
            label={
              emailDomain
                ? `School email ending in @${emailDomain} (required)`
                : "School email (required)"
            }
          >
            <input
              type="email"
              autocomplete="off"
              maxLength={254}
              placeholder={`you@${emailDomain || "school.org"}`}
              value={answers.email}
              onInput={(event) => change({ email: event.currentTarget.value })}
            />
          </Field>
          <div class="field">
            <span class="field-label">Grade (required)</span>
            <Segmented
              label="Grade"
              options={GRADES.map((grade) => ({ value: grade, label: String(grade) }))}
              value={answers.grade}
              onChange={(grade) => change({ grade })}
            />
          </div>
        </div>
      </section>
      <section>
        <h2>Your choices</h2>
        <p class="hint">
          Rank six different seminars using the dropdowns. Use the arrows to reorder.
        </p>
        <ol class="choices">
          {answers.choices.map((_, index) => (
            <ChoiceRow
              key={index}
              index={index}
              seminars={seminars}
              choices={answers.choices}
              onChange={(choices) => change({ choices })}
            />
          ))}
        </ol>
        {hasRepeat && <Message kind="error">Choose each seminar only once.</Message>}
        <p class="hint">Seminar availability may change before scheduling.</p>
      </section>
      <section>
        <h2>Before you submit</h2>
        <label class="choice">
          <input
            type="checkbox"
            checked={answers.isConfirmed}
            onChange={(event) => change({ isConfirmed: event.currentTarget.checked })}
          />
          <span>I have reviewed my six choices above and confirm they are correct.</span>
        </label>
        {error && <Message kind="error">{error}</Message>}
      </section>
      <section class="submit-row">
        <div class="actions">
          <Button
            type="submit"
            kind="primary"
            icon={mdiLock}
            disabled={missing.length > 0 || hasRepeat}
          >
            Submit preferences
          </Button>
          <Button onClick={clear}>Clear form</Button>
        </div>
        <p class="hint">
          {missing.length > 0
            ? `Still needed: ${missing.join(", ")}.`
            : "Your information stays in the school’s Seminar Day planner."}
        </p>
      </section>
    </form>
  );
}

function OpenForm() {
  // Students are about to use this computer, so close the staff pages behind them.
  useEffect(() => plannerStore.lock(), []);
  const details = usePlannerData(getPlannerDetails);
  const seminars = usePlannerData(listSeminars);
  if (seminars.length < FORM_CHOICES) return <ClosedForm />;

  return (
    <div class="student-layout">
      <div class="student-main">
        <div>
          <PageTitle>Choose your Seminar Day sessions</PageTitle>
          <p class="page-subtitle">
            Rank six choices. We’ll use them to build the fairest schedule we can.
          </p>
        </div>
        <PreferenceForm seminars={seminars} emailDomain={details.emailDomain} />
      </div>
      <aside>
        <h2>How it works</h2>
        <ol class="steps">
          {STEPS.map((step, index) => (
            <li key={step.title}>
              <span class="step-badge" aria-hidden="true">
                {index + 1}
              </span>
              <Icon path={step.icon} size={31} />
              <div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
        {details.responsesClose && (
          <p class="with-icon">
            <Icon path={mdiCalendarClock} size={18} />
            Responses close {details.responsesClose}
          </p>
        )}
        <p class="with-icon">
          <Icon path={mdiHelpCircleOutline} size={18} />
          Questions? Ask the Seminar Day team.
        </p>
      </aside>
    </div>
  );
}

function ClosedForm() {
  return (
    <div class="centered">
      <div class="surface card">
        <PageTitle>The form is not open yet</PageTitle>
        <p class="page-subtitle">
          Check back soon. Staff: sign in on this computer first. The form opens once at least{" "}
          {FORM_CHOICES} seminars are imported.
        </p>
      </div>
    </div>
  );
}

export function SubmitPage() {
  const isOpen = plannerStore.phase === "open" || plannerStore.phase === "locked";
  return (
    <PublicLayout links={<a href={ROUTES.overview}>Staff sign in</a>}>
      {isOpen ? <OpenForm /> : <ClosedForm />}
    </PublicLayout>
  );
}
