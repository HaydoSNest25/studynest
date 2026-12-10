import { formatAud } from "@/lib/money";

/** "+$59.90" for money the host received, "−$59.90" for money they paid. */
export const signedAud = (cents: number) => `${cents < 0 ? "−" : "+"}${formatAud(Math.abs(cents))}`;

/** "1 Feb 2027" from "2027-02-01", without time zone surprises. */
export const longDate = (iso: string) =>
  new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export const FEE_STATUS = {
  held: { label: "Refunded after your first hosting", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
  refunded: { label: "Refunded", tone: "bg-brand-50 text-brand-800 ring-brand-200" },
  cancelled: { label: "Cancelled", tone: "bg-zinc-100 text-zinc-600 ring-zinc-200" },
} as const;

export const PAYOUT_STATUS = {
  paid: "Paid",
  pending: "Scheduled",
  in_transit: "On its way",
  canceled: "Cancelled",
  failed: "Failed",
} as const;
