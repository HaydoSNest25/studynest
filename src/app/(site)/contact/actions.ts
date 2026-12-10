"use server";
import { getDb } from "@/db";
import { teamNotifier } from "@/modules/email/server";
import { submitEnquiry, type EnquiryResult } from "@/modules/enquiries/enquiries";

// The enquiry is always saved. If the team can't be emailed, the server logs say so.
export async function sendEnquiry(_previous: EnquiryResult | null, form: FormData): Promise<EnquiryResult> {
  // Hidden field that people never see or fill in; bots usually do. Pretend it worked.
  if (form.get("website")) return { ok: true };
  return submitEnquiry(
    getDb(),
    {
      topic: form.get("topic") ?? "",
      name: form.get("name") ?? "",
      email: form.get("email") ?? "",
      phone: form.get("phone") ?? "",
      town: form.get("town") ?? "",
      message: form.get("message") ?? "",
    },
    teamNotifier("Enquiry email not sent"),
  );
}
