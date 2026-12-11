// Form fields for the hosting forms. Errors are linked to their field for screen readers.
import type { ComponentProps, ReactNode } from "react";
import { DateInput } from "./date-input";

const input =
  "block w-full rounded-xl border border-zinc-300 bg-surface px-3.5 py-2.5 text-base shadow-xs outline-none transition placeholder:text-zinc-400 hover:border-zinc-400 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/15 aria-[invalid=true]:border-red-600";

// Selectable tile: a real radio or checkbox inside a label, styled by its checked state.
const tile =
  "relative flex cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 bg-surface px-4 py-3 text-base transition hover:border-brand-300 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:checked]:ring-1 has-[:checked]:ring-brand-600 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600";
const control = "mt-1 size-4 shrink-0 accent-brand-600 focus:outline-none";

// Buttons for step forms.
export const BUTTON = {
  primary:
    "inline-flex items-center justify-center rounded-full bg-brand-600 px-6 py-2.5 font-semibold text-white shadow-sm transition hover:bg-brand-hover disabled:opacity-50",
  secondary:
    "inline-flex items-center justify-center rounded-full px-6 py-2.5 font-semibold text-brand-700 ring-1 ring-brand-200 transition hover:bg-brand-50 disabled:opacity-50",
};

function Wrapper({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="mb-5">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-zinc-800">{label}</label>
      {children}
      {hint && <p className="mt-1.5 text-sm text-zinc-500">{hint}</p>}
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  );
}

const a11y = (id: string, error?: string) => ({
  id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${id}-error` : undefined,
});

function dateProps({ type: _type, defaultValue, ...rest }: ComponentProps<"input">) {
  void _type;
  return { ...rest, defaultValue: typeof defaultValue === "string" ? defaultValue : undefined };
}

export function TextField({ name, label, hint, error, ...rest }: { name: string; label: string; hint?: string; error?: string } & ComponentProps<"input">) {
  const id = `f-${name}`;
  return (
    <Wrapper id={id} label={label} hint={hint} error={error}>
      {rest.type === "date" ? (
        <DateInput name={name} {...a11y(id, error)} className={input} {...dateProps(rest)} />
      ) : (
        <input name={name} {...a11y(id, error)} className={input} {...rest} />
      )}
    </Wrapper>
  );
}

export function TextArea({ name, label, hint, error, ...rest }: { name: string; label: string; hint?: string; error?: string } & ComponentProps<"textarea">) {
  const id = `f-${name}`;
  return (
    <Wrapper id={id} label={label} hint={hint} error={error}>
      <textarea name={name} rows={5} {...a11y(id, error)} className={input} {...rest} />
    </Wrapper>
  );
}

export function Select({ name, label, options, error, defaultValue }: { name: string; label: string; options: Record<string, string>; error?: string; defaultValue?: string | null }) {
  const id = `f-${name}`;
  return (
    <Wrapper id={id} label={label} error={error}>
      <select name={name} {...a11y(id, error)} className={input} defaultValue={defaultValue ?? ""}>
        <option value="" disabled>Choose one</option>
        {Object.entries(options).map(([value, text]) => (
          <option key={value} value={value}>{text}</option>
        ))}
      </select>
    </Wrapper>
  );
}

export function Choice({ name, legend, options, error, defaultValue }: { name: string; legend: string; options: Record<string, string>; error?: string; defaultValue?: string | null }) {
  const id = `f-${name}`;
  const entries = Object.entries(options);
  // Short answers (Yes/No and the like) sit side by side; longer ones stack.
  const compact = entries.length <= 4 && entries.every(([, t]) => t.length <= 14);
  const cols = compact ? (entries.length === 2 ? "grid-cols-2 sm:max-w-sm" : "grid-cols-2 sm:grid-cols-4") : "sm:grid-cols-2";
  return (
    <fieldset className="mb-6" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-2 text-sm font-semibold text-zinc-800">{legend}</legend>
      <div className={`grid gap-2 ${cols}`}>
        {entries.map(([value, text]) => (
          <label key={value} className={`${tile} ${compact ? "justify-center" : ""}`}>
            <input type="radio" name={name} value={value} defaultChecked={defaultValue === value} className={control} />
            <span className="font-medium text-zinc-800">{text}</span>
          </label>
        ))}
      </div>
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-red-700">{error}</p>}
    </fieldset>
  );
}

export const YES_NO = { yes: "Yes", no: "No" };
export const yesNoValue = (v: boolean | null | undefined) => (v == null ? null : v ? "yes" : "no");

export function Checkboxes({ name, legend, hint, options, error, defaultValue }: { name: string; legend: string; hint?: string; options: Record<string, string>; error?: string; defaultValue?: string[] }) {
  const id = `f-${name}`;
  return (
    <fieldset className="mb-6" aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}>
      <legend className="mb-2 text-sm font-semibold text-zinc-800">{legend}</legend>
      {hint && <p id={`${id}-hint`} className="-mt-1 mb-2 text-sm text-zinc-500">{hint}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {Object.entries(options).map(([value, text]) => (
          <label key={value} className={tile}>
            <input type="checkbox" name={name} value={value} defaultChecked={defaultValue?.includes(value)} className={control} />
            <span className="font-medium text-zinc-800">{text}</span>
          </label>
        ))}
      </div>
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-red-700">{error}</p>}
    </fieldset>
  );
}

// A single "I confirm" checkbox, shown as a highlighted box.
export function Consent({ name, children, error, defaultChecked }: { name: string; children: ReactNode; error?: string; defaultChecked?: boolean }) {
  const id = `f-${name}`;
  return (
    <div className="mb-6">
      <label className={tile}>
        <input type="checkbox" name={name} defaultChecked={defaultChecked} className={control} aria-describedby={error ? `${id}-error` : undefined} />
        <span className="text-zinc-800">{children}</span>
      </label>
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-red-700">{error}</p>}
    </div>
  );
}
