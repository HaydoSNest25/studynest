import { gte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { enquiries, enquiryTopic } from "@/db/schema";
import type { Email, SendEmail } from "@/modules/email/send-email";
import { escapeHtml } from "@/modules/email/templates";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);

export const enquirySchema = z.object({
  topic: z.enum(enquiryTopic.enumValues, { error: "Please choose what your enquiry is about." }),
  name: z.string().trim().min(1, "Please tell us your name.").max(200),
  email: z.email("Please enter a valid email address.").max(320),
  phone: optionalText(30).pipe(z.string().regex(/^[0-9 +()-]*$/, "Use digits, spaces and + only.").nullable()),
  town: optionalText(100),
  message: z.string().trim().min(10, "Please write at least a sentence.").max(5000, "Please keep it under 5,000 characters."),
});

export type EnquiryInput = z.input<typeof enquirySchema>;
export type EnquiryResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Partial<Record<keyof EnquiryInput, string>> };

export const LIMITS = { perEmailPerHour: 3, allPer10Minutes: 30 };

const topicLabels: Record<(typeof enquiryTopic.enumValues)[number], string> = {
  hosting: "Hosting",
  student: "Student accommodation",
  institution: "School, TAFE or university",
  media: "Media",
  other: "Something else",
};

export type Notifier = { to: string; send: SendEmail };

/**
 * Saves a contact-form enquiry. It is stored before anyone is emailed, so an email
 * outage never loses a message. Limits stop one sender (or a bot) flooding the inbox.
 */
export async function submitEnquiry(
  db: Database,
  raw: unknown,
  notifier?: Notifier,
  now: Date = new Date(),
): Promise<EnquiryResult> {
  const parsed = enquirySchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { ok: false, error: "Please check the highlighted fields.", fieldErrors };
  }
  const input = parsed.data;

  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const tenMinutesAgo = new Date(now.getTime() - 10 * 60 * 1000);
  const [counts] = await db
    .select({
      fromSender: sql<number>`(count(*) filter (where lower(${enquiries.email}) = lower(${input.email})))::int`,
      everyone: sql<number>`(count(*) filter (where ${enquiries.createdAt} >= ${tenMinutesAgo.toISOString()}::timestamptz))::int`,
    })
    .from(enquiries)
    .where(gte(enquiries.createdAt, hourAgo));
  if (counts!.fromSender >= LIMITS.perEmailPerHour || counts!.everyone >= LIMITS.allPer10Minutes) {
    return { ok: false, error: "We've received several messages in a short time. Please try again in an hour." };
  }

  const [saved] = await db.insert(enquiries).values({ ...input, createdAt: now }).returning({ id: enquiries.id });

  if (notifier) {
    try {
      await notifier.send(notificationEmail(notifier.to, saved!.id, input));
    } catch (error) {
      // Already saved; the admin inbox (milestone 5) shows it regardless.
      console.error("Enquiry notification failed:", error instanceof Error ? error.message : "unknown");
    }
  }
  return { ok: true };
}

function notificationEmail(to: string, id: number, input: z.output<typeof enquirySchema>): Email {
  const lines: [string, string][] = [
    ["Topic", topicLabels[input.topic]],
    ["Name", input.name],
    ["Email", input.email],
    ...(input.phone ? [["Phone", input.phone] as [string, string]] : []),
    ...(input.town ? [["Town", input.town] as [string, string]] : []),
  ];
  return {
    to,
    subject: `New StudyNest enquiry #${id}: ${topicLabels[input.topic]}`,
    text: `${lines.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${input.message}`,
    html:
      lines.map(([k, v]) => `<p><strong>${k}:</strong> ${escapeHtml(v)}</p>`).join("") +
      `<p style="white-space:pre-wrap">${escapeHtml(input.message)}</p>`,
  };
}
