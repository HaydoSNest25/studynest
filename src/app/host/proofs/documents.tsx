import { PROOF_TYPE_LABEL, type ProofRow, type proofProgress } from "@/modules/hosts/property-proofs";
import { removeProofDocument } from "./actions";
import { ProofUploader } from "./uploader";

const STATE = {
  needed: { label: "Needed", tone: "bg-zinc-100 text-zinc-700" },
  waiting: { label: "Sent, waiting for our team", tone: "bg-amber-50 text-amber-800" },
  accepted: { label: "Accepted", tone: "bg-brand-50 text-brand-800" },
  rejected: { label: "Please send another", tone: "bg-red-50 text-red-800" },
} as const;

const dateFmt = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Sydney" });

/** "Permission to host" documents: one panel per thing we need to see (D-016). */
export function ProofDocuments({
  groups,
  proofs,
  editable,
}: {
  groups: ReturnType<typeof proofProgress>;
  proofs: ProofRow[];
  editable: boolean;
}) {
  return (
    <section id="documents" aria-labelledby="documents-title" className="mt-8 scroll-mt-6">
      <h2 id="documents-title" className="font-display text-xl font-bold">Documents That Show You Can Host</h2>
      <p className="mt-1 text-zinc-600">
        Our team looks at each document to confirm you can offer a room at this address. As soon as it&apos;s checked we{" "}
        <strong>delete the file</strong> and keep only a note of what it was, the outcome and the date. Only our team ever sees it.
      </p>
      <ul className="mt-4 space-y-4">
        {groups.map((g) => {
          const state = STATE[g.state];
          const mine = proofs.filter((p) => g.accepts.includes(p.documentType));
          return (
            <li key={g.key} className="rounded-xl border border-zinc-200 bg-surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="font-semibold">{g.title}</h3>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${state.tone}`}>{state.label}</span>
              </div>
              <p className="mt-1 text-sm text-zinc-600">{g.help}</p>
              {g.note && (
                <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800"><strong>Our team said:</strong> {g.note}</p>
              )}
              {mine.length > 0 && (
                <ul className="mt-3 divide-y divide-zinc-100 text-sm">
                  {mine.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        {PROOF_TYPE_LABEL[p.documentType]} · sent {dateFmt.format(p.uploadedAt)}
                        {p.status === "pending" ? "" : p.status === "accepted" ? " · accepted, file deleted" : " · not accepted, file deleted"}
                      </span>
                      {p.status === "pending" && editable && (
                        <form action={removeProofDocument}>
                          <input type="hidden" name="proofId" value={p.id} />
                          <button type="submit" className="text-sm text-red-700 underline">
                            Remove<span className="sr-only"> {PROOF_TYPE_LABEL[p.documentType]}</span>
                          </button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {editable && g.state !== "accepted" && (
                <ProofUploader
                  options={g.accepts.map((t) => ({ value: t, label: PROOF_TYPE_LABEL[t] }))}
                  label={g.state === "needed" ? "Upload document" : "Upload another"}
                />
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-zinc-500">
        Tip: a clear phone photo of the page is fine. You can cover account numbers, but leave your name and the address showing.
      </p>
    </section>
  );
}
