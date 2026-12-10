"use client";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { uploadProofDocument } from "./actions";

const MAX_BYTES = 4 * 1024 * 1024;

export function ProofUploader({ options, label }: { options: { value: string; label: string }[]; label: string }) {
  const router = useRouter();
  const id = useId();
  const [type, setType] = useState(options.length === 1 ? options[0]!.value : "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!type) return setMessage({ tone: "error", text: "First choose what the document is." });
    if (file.size > MAX_BYTES) return setMessage({ tone: "error", text: "That file is over 4 MB. Try a photo of the page, or a smaller PDF." });
    setBusy(true);
    setMessage({ tone: "info", text: "Uploading…" });
    try {
      const form = new FormData();
      form.append("documentType", type);
      form.append("file", file);
      const result = await uploadProofDocument(form);
      setMessage(result.ok ? { tone: "info", text: "Uploaded. Our team will check it, then delete the file." } : { tone: "error", text: result.error });
    } catch {
      setMessage({ tone: "error", text: "That upload didn't work. Check your connection and try again." });
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="mt-3">
      {options.length > 1 && (
        <div className="mb-3">
          <label htmlFor={`${id}-type`} className="mb-1 block text-sm font-medium">Type of document</label>
          <select
            id={`${id}-type`}
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2 text-base sm:w-auto"
          >
            <option value="">Choose…</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      )}
      <label className="inline-block cursor-pointer rounded-md px-4 py-2 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600">
        {busy ? "Uploading…" : label}
        <input
          type="file"
          accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <span className="ml-3 text-xs text-zinc-500">PDF, JPEG or PNG, up to 4 MB</span>
      {message && (
        <p role={message.tone === "error" ? "alert" : "status"} className={`mt-2 text-sm ${message.tone === "error" ? "text-red-700" : "text-zinc-600"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
