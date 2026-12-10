"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { shrink } from "@/components/photos/shrink";
import { uploadListingPhoto } from "../actions";

export function PhotoUploader({ listingId, remaining }: { listingId: number; remaining: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const chosen = [...files].slice(0, remaining);
    setBusy(true);
    const problems: string[] = [];
    let done = 0;
    for (const file of chosen) {
      setMessage({ tone: "info", text: `Uploading ${done + 1} of ${chosen.length}…` });
      try {
        const form = new FormData();
        form.append("photo", await shrink(file), "photo.jpg");
        const result = await uploadListingPhoto(listingId, form);
        if (result.ok) done += 1;
        else problems.push(`${file.name}: ${result.error}`);
      } catch {
        problems.push(`${file.name}: we couldn't read this photo. Try a JPEG or PNG.`);
      }
    }
    if (files.length > chosen.length) problems.push(`Only ${remaining} more photo${remaining === 1 ? "" : "s"} could be added.`);
    setBusy(false);
    setMessage(
      problems.length
        ? { tone: "error", text: `${done} uploaded. ${problems.join(" ")}` }
        : { tone: "info", text: `${done} photo${done === 1 ? "" : "s"} uploaded.` },
    );
    router.refresh();
  }

  return (
    <div>
      <label className="inline-block cursor-pointer rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
        {busy ? "Uploading…" : "Add photos"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic"
          multiple
          className="sr-only"
          disabled={busy || remaining < 1}
          onChange={(e) => {
            void upload(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {message && (
        <p role={message.tone === "error" ? "alert" : "status"} className={`mt-2 text-sm ${message.tone === "error" ? "text-red-700" : "text-zinc-600"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
