"use client";
import { useActionState } from "react";
import { Alert, Button } from "@/components/form";
import { Captcha } from "@/components/captcha";
import { sendEnquiry } from "./actions";

const input =
  "block w-full rounded-md border border-zinc-300 px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600 aria-[invalid=true]:border-red-600";

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <span id={id} className="mt-1 block text-sm text-red-700">
      {message}
    </span>
  ) : null;
}

export function ContactForm() {
  const [state, action, pending] = useActionState(sendEnquiry, null);
  if (state?.ok) {
    return (
      <Alert tone="info">
        Thanks, your message has been sent. We&apos;ll reply by email, usually within two business days.
      </Alert>
    );
  }
  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const field = (name: keyof typeof errors) => ({
    name,
    id: `contact-${name}`,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `contact-${name}-error` : undefined,
    className: input,
  });

  return (
    <form action={action} noValidate>
      {state && !state.ok && <Alert>{state.error}</Alert>}
      <label className="mb-4 block" htmlFor="contact-topic">
        <span className="mb-1 block text-sm font-medium">What&apos;s it about?</span>
        <select {...field("topic")} defaultValue="">
          <option value="" disabled>Choose one</option>
          <option value="hosting">Becoming a host</option>
          <option value="student">Finding accommodation</option>
          <option value="institution">School, TAFE or university</option>
          <option value="media">Media</option>
          <option value="other">Something else</option>
        </select>
        <FieldError id="contact-topic-error" message={errors.topic} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="mb-4 block" htmlFor="contact-name">
          <span className="mb-1 block text-sm font-medium">Your name</span>
          <input {...field("name")} autoComplete="name" required maxLength={200} />
          <FieldError id="contact-name-error" message={errors.name} />
        </label>
        <label className="mb-4 block" htmlFor="contact-email">
          <span className="mb-1 block text-sm font-medium">Email</span>
          <input {...field("email")} type="email" autoComplete="email" required />
          <FieldError id="contact-email-error" message={errors.email} />
        </label>
        <label className="mb-4 block" htmlFor="contact-phone">
          <span className="mb-1 block text-sm font-medium">Phone (optional)</span>
          <input {...field("phone")} type="tel" autoComplete="tel" maxLength={30} />
          <FieldError id="contact-phone-error" message={errors.phone} />
        </label>
        <label className="mb-4 block" htmlFor="contact-town">
          <span className="mb-1 block text-sm font-medium">Town (optional)</span>
          <input {...field("town")} autoComplete="address-level2" maxLength={100} />
          <FieldError id="contact-town-error" message={errors.town} />
        </label>
      </div>
      <label className="mb-4 block" htmlFor="contact-message">
        <span className="mb-1 block text-sm font-medium">Message</span>
        <textarea {...field("message")} rows={6} required maxLength={5000} />
        <FieldError id="contact-message-error" message={errors.message} />
      </label>
      {/* Spam trap: hidden from people and screen readers. */}
      <div aria-hidden className="absolute -left-[9999px]">
        <label>
          Website <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <p className="mb-6 text-sm text-zinc-600">
        We use these details only to reply to your message. We never sell them or share them for marketing.
      </p>
      <Captcha action="contact" attempt={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send Message"}
      </Button>
    </form>
  );
}
