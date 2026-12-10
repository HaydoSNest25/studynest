import { Icon } from "@/components/app/icons";
import { RENT_BADGE_LABEL, type RentBadge } from "@/modules/affordability/affordability";

export function StudentBadges({ verified, rent }: { verified: boolean; rent: RentBadge }) {
  const rentTone = rent === "covered" ? "bg-brand-50 text-brand-800 ring-brand-200" : rent === "stretch" ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-zinc-100 text-zinc-700 ring-zinc-200";
  return (
    <span className="flex flex-wrap gap-2">
      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium ring-1 ${verified ? "bg-brand-50 text-brand-800 ring-brand-200" : "bg-zinc-100 text-zinc-700 ring-zinc-200"}`}>
        {verified && <Icon name="check" className="size-4" />}
        {verified ? "Student verified" : "Student not verified"}
      </span>
      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium ring-1 ${rentTone}`}>{RENT_BADGE_LABEL[rent]}</span>
    </span>
  );
}
