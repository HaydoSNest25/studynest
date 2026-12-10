"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { shrink } from "@/components/photos/shrink";
import { uploadHostPhoto } from "./actions";

export function HostPhotoUploader({ hasPhoto }: { hasPhoto: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage({ tone: "info", text: "Uploading…" });
    try {
      const form = new FormData();
      form.append("photo", await shrink(file), "photo.jpg");
      const result = await uploadHostPhoto(form);
      setMessage(result.ok ? { tone: "info", text: "Photo uploaded. Our team will check it." } : { tone: "error", text: result.error });
    } catch {
      setMessage({ tone: "error", text: "We couldn't read this photo. Try a JPEG or PNG." });
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <div>
      <label className="inline-block cursor-pointer rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-hover has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
        {busy ? "Uploading…" : hasPhoto ? "Change photo" : "Add a photo of you"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            void upload(e.target.files?.[0]);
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
