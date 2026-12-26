import { mdiClose, mdiEye, mdiEyeOff } from "@mdi/js";
import type { ComponentChildren } from "preact";
import { useId, useState } from "preact/hooks";
import { Icon } from "./icon";

/** A label wrapped around its control. */
export function Field({
  label,
  hint,
  class: className = "",
  children,
}: {
  label: string;
  hint?: string;
  class?: string;
  children: ComponentChildren;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: The control is always passed as a child.
    <label class={`field ${className}`}>
      <span class="field-label">{label}</span>
      {children}
      {hint && <span class="hint">{hint}</span>}
    </label>
  );
}

export function PasswordField({
  label,
  value,
  onInput,
  isNew = false,
  hint,
}: {
  label: string;
  value: string;
  onInput: (value: string) => void;
  /** Helps password managers offer to create a password instead of filling one in. */
  isNew?: boolean;
  hint?: string;
}) {
  const id = useId();
  const [isVisible, setVisible] = useState(false);
  const input = {
    id,
    autocomplete: isNew ? "new-password" : "current-password",
    required: true,
    "aria-describedby": hint && `${id}-hint`,
    value,
    onInput: (event: { currentTarget: HTMLInputElement }) => onInput(event.currentTarget.value),
  };
  return (
    <div class="field">
      <label class="field-label" for={id}>
        {label}
      </label>
      <div class="input-with-button">
        {isVisible ? <input type="text" {...input} /> : <input type="password" {...input} />}
        <button
          type="button"
          class="icon-button"
          aria-label={isVisible ? "Hide password" : "Show password"}
          onClick={() => setVisible(!isVisible)}
        >
          <Icon path={isVisible ? mdiEyeOff : mdiEye} />
        </button>
      </div>
      {hint && (
        <span class="hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
    </div>
  );
}

export function SearchField({
  label,
  value,
  onInput,
}: {
  label: string;
  value: string;
  onInput: (value: string) => void;
}) {
  return (
    <div class="input-with-button search-field">
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        autocomplete="off"
        value={value}
        onInput={(event) => onInput(event.currentTarget.value)}
      />
      {value && (
        <button
          type="button"
          class="icon-button"
          aria-label="Clear search"
          onClick={() => onInput("")}
        >
          <Icon path={mdiClose} size={16} />
        </button>
      )}
    </div>
  );
}

/** A row of connected buttons where exactly one can be chosen. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <div class="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}
