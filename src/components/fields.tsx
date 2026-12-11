// Form fields for the hosting forms. Errors are linked to their field for screen readers.
import type { ComponentProps, ReactNode } from "react";
import { DateInput } from "./date-input";

const input =
  "block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600 aria-[invalid=true]:border-red-600";

function Wrapper({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="mb-5">
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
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
  return (
    <fieldset className="mb-5" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="space-y-2">
        {Object.entries(options).map(([value, text]) => (
          <label key={value} className="flex items-start gap-2 text-base">
            <input type="radio" name={name} value={value} defaultChecked={defaultValue === value} className="mt-1.5" />
            <span>{text}</span>
          </label>
        ))}
      </div>
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-700">{error}</p>}
    </fieldset>
  );
}

export const YES_NO = { yes: "Yes", no: "No" };
export const yesNoValue = (v: boolean | null | undefined) => (v == null ? null : v ? "yes" : "no");

export function Checkboxes({ name, legend, hint, options, error, defaultValue }: { name: string; legend: string; hint?: string; options: Record<string, string>; error?: string; defaultValue?: string[] }) {
  const id = `f-${name}`;
  return (
    <fieldset className="mb-5" aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      {hint && <p id={`${id}-hint`} className="-mt-1 mb-2 text-xs text-zinc-500">{hint}</p>}
      <div className="space-y-2">
        {Object.entries(options).map(([value, text]) => (
          <label key={value} className="flex items-start gap-2 text-base">
            <input type="checkbox" name={name} value={value} defaultChecked={defaultValue?.includes(value)} className="mt-1.5" />
            <span>{text}</span>
          </label>
        ))}
      </div>
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-700">{error}</p>}
    </fieldset>
  );
}
