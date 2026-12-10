"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { uploadListingPhoto } from "../actions";

const LONG_EDGE = 1600;
const MAX_BYTES = 1_400_000;

// Shrinks a photo in the browser and re-saves it as a JPEG. That keeps uploads
// small and also drops the phone's hidden location data (the server strips it too).
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, LONG_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("too large");
}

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
      <label className="inline-block cursor-pointer rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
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
