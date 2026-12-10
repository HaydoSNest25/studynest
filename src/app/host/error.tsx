"use client";
import { PageError } from "@/components/app/page-error";

export default function HostError({ error, retry }: { error: unknown; retry: () => void }) {
  return <PageError error={error} retry={retry} />;
}
