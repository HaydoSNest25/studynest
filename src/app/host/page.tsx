import Link from "next/link";
import { Suspense } from "react";
import { Alert } from "@/components/form";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { getHostOnboarding, SECTIONS } from "@/modules/hosts/onboarding";
import { submitHostApplication } from "./actions";
import { SECTION_INFO, STATUS_INFO } from "./labels";

export default function HostHome(props: PageProps<"/host">) {
  return (
    <>
      <h1 className="mb-2 font-display text-3xl font-bold tracking-tight">Your hosting</h1>
      <Suspense fallback={<p className="text-zinc-600">Loading…</p>}>
        <Overview {...props} />
      </Suspense>
    </>
  );
}

async function Overview({ searchParams }: PageProps<"/host">) {
  const me = await requireUser({ roles: ["host"] });
  const params = await searchParams;
  const state = await getHostOnboarding(getDb(), me.id);
  const status = STATUS_INFO[state.status];
  const done = SECTIONS.filter((s) => state.sections[s]).length;
  return (
    <>
      <p className="mb-6 text-zinc-600">
        Status: <strong className="text-zinc-900">{status.label}</strong>
      </p>
      {typeof params.error === "string" && <Alert>{params.error}</Alert>}
      {params.sent && <Alert tone="info">Your details have been sent. We&apos;ll be in touch soon.</Alert>}
      {typeof params.saved === "string" && params.saved in SECTION_INFO && (
        <Alert tone="info">Saved: {SECTION_INFO[params.saved as keyof typeof SECTION_INFO].title}.</Alert>
      )}
      <div className="mb-6 rounded-xl border border-brand-200 bg-brand-50 p-5 text-brand-900">
        <p>{status.message}</p>
        {state.host?.reviewNote && state.status !== "submitted" && (
          <p className="mt-3 whitespace-pre-wrap rounded-lg bg-white p-3 text-zinc-800">
            <strong className="block text-sm text-zinc-500">Note from our team</strong>
            {state.host.reviewNote}
          </p>
        )}
      </div>

      <h2 className="mb-3 text-lg font-semibold">Your details ({done} of {SECTIONS.length} done)</h2>
      <ol className="mb-8 space-y-3">
        {SECTIONS.map((section, i) => {
          const info = SECTION_INFO[section];
          const complete = state.sections[section];
          return (
            <li key={section} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-5">
              <div>
                <p className="font-semibold">
                  {i + 1}. {info.title}{" "}
                  <span className={`ml-1 text-sm font-medium ${complete ? "text-brand-700" : "text-amber-700"}`}>
                    {complete ? "✓ Done" : "To do"}
                  </span>
                </p>
                <p className="text-sm text-zinc-600">{info.summary}</p>
              </div>
              {state.editable && (
                <Link href={`/host/${section}`} className="rounded-md px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
                  {complete ? "Edit" : "Start"}
                  <span className="sr-only"> {info.title}</span>
                </Link>
              )}
            </li>
          );
        })}
      </ol>

      {state.editable && (
        <form action={submitHostApplication} className="rounded-xl border border-zinc-200 bg-white p-5">
          <p className="mb-4 text-sm text-zinc-600">
            When everything is done, send your details to our team. We&apos;ll then arrange a short video call to see your
            photo ID. We never keep a copy of it.
          </p>
          <button
            type="submit"
            disabled={!state.readyToSubmit}
            className="rounded-md bg-brand-600 px-5 py-2.5 font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Send my details for review
          </button>
          {!state.readyToSubmit && <p className="mt-2 text-sm text-zinc-500">Finish every section first.</p>}
        </form>
      )}
    </>
  );
}
