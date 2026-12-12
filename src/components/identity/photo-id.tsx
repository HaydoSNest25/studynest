// The photo ID panel shared by hosts and students (D-011, D-068). Stripe runs the check;
// StudyNest only learns whether it passed.
import { Panel } from "@/components/app/app-shell";
import type { IdentityState } from "@/modules/identity/identity";

const button = "rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-hover";
const quiet = "rounded-full px-5 py-2.5 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50";

const idInfo = (nameField: string): Record<IdentityState, { label: string; tone: string; message: string }> => ({
  not_started: {
    label: "To do",
    tone: "text-amber-700",
    message: "Take a photo of your driver licence, passport or photo card, then a quick selfie. It takes about two minutes on your phone or computer.",
  },
  in_progress: { label: "Started, not finished", tone: "text-amber-700", message: "Pick up where you left off." },
  retry: {
    label: "Please try again",
    tone: "text-amber-700",
    message: "Stripe couldn't read your ID that time. Try again in good light, with the whole card in view and no glare.",
  },
  processing: {
    label: "Being checked",
    tone: "text-zinc-700",
    message: "Stripe is checking your ID. This usually takes a few minutes.",
  },
  passed: { label: "✓ Verified", tone: "text-brand-700", message: "Your photo ID has been verified. Thanks!" },
  needs_staff: {
    label: "We'll be in touch",
    tone: "text-amber-700",
    message:
      `Stripe checked your ID, but it didn't match the name in '${nameField}' or showed you're under 18. Make sure '${nameField}' uses the name on your ID. Our team will contact you to sort it out.`,
  },
});

export function PhotoId({
  state,
  begin,
  check,
  nameField,
}: {
  state: IdentityState;
  begin: () => Promise<void>;
  check: () => Promise<void>;
  nameField: string;
}) {
  const info = idInfo(nameField)[state];
  return (
    <Panel className="mb-6" title="Verify Your Photo ID" icon="id" id="photo-id">
      <p className={`mb-2 text-sm font-medium ${info.tone}`}>{info.label}</p>
      <p className="mb-3 text-sm text-zinc-600">{info.message}</p>
      {state !== "passed" && state !== "needs_staff" && (
        <p className="mb-4 text-xs text-zinc-500">
          This happens on Stripe&apos;s secure page. Stripe keeps the images; StudyNest only learns whether the check
          passed. Test mode: use Stripe&apos;s test options, not a real ID.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {(state === "not_started" || state === "in_progress" || state === "retry") && (
          <form action={begin}>
            <button type="submit" className={button}>
              {state === "not_started" ? "Verify My ID with Stripe" : state === "retry" ? "Try Again" : "Continue with Stripe"}
            </button>
          </form>
        )}
        {(state === "processing" || state === "in_progress") && (
          <form action={check}>
            <button type="submit" className={quiet}>Check Status</button>
          </form>
        )}
      </div>
    </Panel>
  );
}
