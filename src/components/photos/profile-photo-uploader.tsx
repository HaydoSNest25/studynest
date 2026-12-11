"use client";
// Picks a photo, shrinks it to a JPEG in the browser, and hands it to a server action.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { shrink } from "@/components/photos/shrink";

export type PhotoUploadResult = { ok: true } | { ok: false; error: string };

export function ProfilePhotoUploader({
  hasPhoto,
  upload,
  done = "Photo uploaded.",
  addLabel = "Add a photo of you",
}: {
  hasPhoto: boolean;
  upload: (form: FormData) => Promise<PhotoUploadResult>;
  done?: string;
  addLabel?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  async function send(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage({ tone: "info", text: "Uploading…" });
    try {
      const form = new FormData();
      form.append("photo", await shrink(file), "photo.jpg");
      const result = await upload(form);
      setMessage(result.ok ? { tone: "info", text: done } : { tone: "error", text: result.error });
    } catch {
      setMessage({ tone: "error", text: "We couldn't read this photo. Try a JPEG or PNG." });
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <div>
      <label className="inline-block cursor-pointer rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-hover has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
        {busy ? "Uploading…" : hasPhoto ? "Change photo" : addLabel}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            void send(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {message && (
        <p aria-live="polite" className={`mt-2 text-sm ${message.tone === "error" ? "text-red-700" : "text-zinc-600"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
