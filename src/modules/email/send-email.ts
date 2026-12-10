import type { AuthEnv } from "@/lib/env";

export type Email = { to: string; subject: string; text: string; html: string };
export type SendEmail = (email: Email) => Promise<void>;

// Builds the sender for the configured transport. Resend is called over plain
// HTTPS (no SDK) so swapping to AWS SES at launch only touches this file.
export function createEmailSender(config: Pick<AuthEnv, "email" | "emailFrom">): SendEmail {
  if (config.email.transport === "console") {
    // Localhost only (enforced in authEnv). Lets a developer click links from the terminal.
    return async (email) => {
      console.info(`\n[email] to ${email.to}: ${email.subject}\n${email.text}\n`);
    };
  }
  const { apiKey } = config.email;
  return async (email) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.emailFrom, ...email }),
    });
    if (!response.ok) {
      // Status only: the response body can echo the recipient address.
      throw new Error(`Email provider rejected the message (HTTP ${response.status})`);
    }
  };
}
