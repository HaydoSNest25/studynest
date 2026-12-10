import { describe, expect, it } from "vitest";
import {
  hostDecisionEmail,
  hostSubmittedEmail,
  listingDecisionEmail,
  newMessageEmail,
  teamMessageEmail,
  verificationEmail,
} from "./templates";

describe("email templates", () => {
  it("escapes names and links in the HTML version", () => {
    const email = verificationEmail("a@b.co", "<script>x</script>", "https://x.au/v?a=1&b=2");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).toContain("a=1&amp;b=2");
    expect(email.text).toContain("https://x.au/v?a=1&b=2");
  });

  it("includes the reviewer's note in host decision emails, escaped", () => {
    const email = hostDecisionEmail("h@b.co", "Jo", "changes_requested", "Add a <b>photo</b>\nThanks", "https://x.au/host");
    expect(email.subject).toMatch(/changes/);
    expect(email.text).toContain("Note from our team:\nAdd a <b>photo</b>");
    expect(email.html).toContain("Add a &lt;b&gt;photo&lt;/b&gt;<br>Thanks");
    expect(email.html).toContain('href="https://x.au/host"');
  });

  it("leaves the note out when there is none", () => {
    const email = hostDecisionEmail("h@b.co", "Jo", "approved", null, "https://x.au/host");
    expect(email.text).not.toContain("Note from our team");
    expect(email.subject).toMatch(/approved/);
  });

  it("tells the team about a new host without personal details", () => {
    const email = hostSubmittedEmail("team@x.au", "Jo <Smith>", "Wagga Wagga", "https://x.au/admin/hosts/1");
    expect(email.html).toContain("Jo &lt;Smith&gt;");
    expect(email.text).not.toMatch(/@/);
  });

  it("escapes listing titles chosen by hosts", () => {
    const email = listingDecisionEmail("h@b.co", "Jo", "<img src=x>", "approved", null, "https://x.au/host/listings/1");
    expect(email.html).not.toContain("<img");
    expect(email.subject).toContain("<img src=x>"); // plain-text subject is not HTML
  });

  it("announces new messages without quoting them, escaping the subject", () => {
    const email = newMessageEmail("jo@example.com", "Jo", "<b>Bond</b> question", "https://studynest.au/host/messages/1");
    expect(email.html).toContain("&lt;b&gt;Bond&lt;/b&gt; question");
    expect(email.text).toContain('"<b>Bond</b> question"');
    const team = teamMessageEmail("team@example.com", "Jo <Host>", "Help", "https://studynest.au/admin/messages/1");
    expect(team.html).toContain("Jo &lt;Host&gt;");
  });
});
