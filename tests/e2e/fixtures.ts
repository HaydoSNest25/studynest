import { test as base, expect } from "@playwright/test";

// Every browser test also fails if the page hits a script error or the browser
// blocks something under our Content-Security-Policy, so a too-strict (or
// broken) policy can't slip through.
export const test = base.extend<{ pageProblems: void }>({
  pageProblems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("pageerror", (err) => problems.push(`page error: ${err.message}`));
      page.on("console", (msg) => {
        if (msg.type() === "error" && /Content Security Policy|Refused to/i.test(msg.text())) {
          problems.push(`blocked: ${msg.text()}`);
        }
      });
      await use();
      expect(problems, problems.join("\n")).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
