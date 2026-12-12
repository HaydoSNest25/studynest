import { afterEach, describe, expect, it, vi } from "vitest";
import { brandEmail, styleFragment } from "./layout";
import { createEmailSender } from "./send-email";
import { changeEmailConfirmationEmail, passwordResetEmail } from "./templates";

describe("branded emails (D-033)", () => {
  it("turns the main link into a button and signs off from the team", () => {
    const html = styleFragment('<p>Hi Sam,</p><p><a href="https://studynest.au/x">Open it</a></p><p>StudyNest</p>');
    expect(html).toContain('<table role="presentation"');
    expect(html).toMatch(/<a style="[^"]*color:#ffffff[^"]*" href="https:\/\/studynest.au\/x">Open it &rarr;<\/a>/);
    expect(html.match(/style=/g)!.length).toBe(html.match(/<(p|a|td|table)\b/g)!.length);
    expect(html).toContain("The StudyNest team");
  });

  it("wraps every email with the logo, a preview line and the safety footer", () => {
    const branded = brandEmail(passwordResetEmail("sam@example.com", "Sam", "https://studynest.au/reset?t=1"), "https://studynest.au");
    expect(branded.html).toContain("cid:studynest-logo");
    expect(branded.html).toContain("our links only ever go to studynest.au");
    expect(branded.html).toContain("https://studynest.au/account");
    expect(branded.html).toContain("Someone asked to reset the password");
    expect(branded.text).toContain("Our links only ever go to studynest.au");
    expect(branded.subject).toBe("Reset your StudyNest password");
  });

  it("never lets typed-in text become HTML", () => {
    const email = changeEmailConfirmationEmail("a@example.com", "<b>Sam</b>", '"><script>alert(1)</script>@x.com', "https://studynest.au/v");
    const branded = brandEmail(email, "https://studynest.au");
    expect(branded.html).not.toContain("<script>");
    expect(branded.html).not.toContain("<b>Sam</b>");
  });
});

describe("sending through Resend", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("sends the branded email with the logo attached inline", async () => {
    const calls: { body: string }[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      calls.push(init);
      return new Response("{}", { status: 200 });
    });
    const send = createEmailSender({ email: { transport: "resend", apiKey: "re_test" }, emailFrom: "StudyNest <no-reply@mail.studynest.au>", baseUrl: "https://studynest.au" });
    await send(passwordResetEmail("sam@example.com", "Sam", "https://studynest.au/reset"));
    const body = JSON.parse(calls[0]!.body);
    expect(body.attachments[0]).toMatchObject({ content_id: "studynest-logo", filename: "studynest.png" });
    expect(body.html).toContain("cid:studynest-logo");
    expect(body.to).toBe("sam@example.com");
  });
});
