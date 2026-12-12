import { describe, expect, it, vi } from "vitest";
import { NCC_API, nccClient, nccWebhookAuthorised, parseNccWebhook } from "./ncc";

const env = { NCC_API_KEY: "ZmwOJHOTl0ME5AdK", NCC_API_SECRET: "tizuSqdzfHf0sqTG", NCC_WEBHOOK_TOKEN: "x".repeat(32), NCC_CHECK_TYPE: "EMPLOYMENT" };

describe("National Crime Check client", () => {
  it("is off without all three settings", () => {
    expect(nccClient({ ...env, NCC_WEBHOOK_TOKEN: undefined })).toBeNull();
  });

  it("creates a check with Basic auth and returns the id and continue link", async () => {
    const f = vi.fn(async () => Response.json({ id: 7654321, continue_url: "https://ncc.example/continue/abc" }));
    const out = await nccClient(env, f as unknown as typeof fetch)!.createCheck({ firstName: "Harper", lastName: "Host", email: "h@example.com" });
    expect(out).toEqual({ externalRef: "7654321", inviteUrl: "https://ncc.example/continue/abc" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${NCC_API}/checks/create`);
    expect((init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from("ZmwOJHOTl0ME5AdK:tizuSqdzfHf0sqTG").toString("base64")}`);
    expect(JSON.parse(String(init.body))).toMatchObject({ first_name: "Harper", last_name: "Host", email: "h@example.com", type: "EMPLOYMENT" });
  });

  it("explains duplicates and failures plainly", async () => {
    const dup = vi.fn(async () => Response.json({ message: "duplicate" }, { status: 409 }));
    await expect(nccClient(env, dup as unknown as typeof fetch)!.createCheck({ firstName: "A", lastName: "B", email: "a@b.co" })).rejects.toThrow(/already has a check/);
    const bad = vi.fn(async () => Response.json({ message: "nope" }, { status: 500 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(nccClient(env, bad as unknown as typeof fetch)!.createCheck({ firstName: "A", lastName: "B", email: "a@b.co" })).rejects.toThrow(/try again/);
  });
});

describe("NCC webhooks", () => {
  it("need our token", () => {
    expect(nccWebhookAuthorised(`Bearer ${"x".repeat(32)}`, env.NCC_WEBHOOK_TOKEN)).toBe(true);
    expect(nccWebhookAuthorised("x".repeat(32), env.NCC_WEBHOOK_TOKEN)).toBe(true);
    expect(nccWebhookAuthorised("Bearer wrong", env.NCC_WEBHOOK_TOKEN)).toBe(false);
    expect(nccWebhookAuthorised(null, env.NCC_WEBHOOK_TOKEN)).toBe(false);
  });

  it("read only the id and status", () => {
    expect(parseNccWebhook({ check: { id: 12, status: "Completed", first_name: "Harper" } })).toEqual({ externalRef: "12", status: "Completed", kind: "ready" });
    expect(parseNccWebhook({ check_id: "12", status: "Submitted to police" })).toMatchObject({ kind: "progress" });
    expect(parseNccWebhook({ id: 12, status: "Cancelled" })).toMatchObject({ kind: "cancelled" });
    expect(parseNccWebhook({ hello: "world" })).toBeNull();
  });
});
