import { describe, expect, it } from "vitest";
import { verificationEmail } from "./templates";

describe("email templates", () => {
  it("escapes names and links in the HTML version", () => {
    const email = verificationEmail("a@b.co", "<script>x</script>", "https://x.au/v?a=1&b=2");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).toContain("a=1&amp;b=2");
    expect(email.text).toContain("https://x.au/v?a=1&b=2");
  });
});
