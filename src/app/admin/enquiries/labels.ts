import type { EnquiryStatus } from "@/modules/admin/admin";

export const STATUS_LABELS: Record<EnquiryStatus, string> = { new: "New", in_progress: "In progress", closed: "Closed" };
export const TOPIC_LABELS: Record<string, string> = {
  hosting: "Hosting",
  student: "Student",
  institution: "Institution",
  media: "Media",
  other: "Other",
};
