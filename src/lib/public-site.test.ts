import { afterEach, describe, expect, it, vi } from "vitest";
import { isPublicLaunch, isPublicSiteHost, marketingUrl, publicSiteDecision, publicSiteHosts } from "./public-site";

describe("publicSiteDecision", () => {
  it("serves the marketing pages and their files", () => {
    for (const path of ["/", "/about", "/hosts", "/students/", "/contact", "/careers/kitchen-hand", "/_next/static/x.js", "/brand/studynest-mark.svg", "/robots.txt", "/sitemap.xml"]) {
      expect(publicSiteDecision(path), path).toBe("allow");
    }
  });

  it("sends sign-in, sign-up, rooms and signed-in areas home", () => {
    for (const path of ["/sign-in", "/sign-up", "/forgot-password", "/rooms", "/rooms/abc", "/admin", "/admin/enquiries", "/host", "/student", "/account", "/bookings", "/pay/t", "/references/x", "/deals", "/go/x", "/maps/area", "/aboutx"]) {
      expect(publicSiteDecision(path), path).toBe("home");
    }
  });

  it("answers 404 for API routes other than health, analytics, cron and webhooks", () => {
    expect(publicSiteDecision("/api/auth/sign-up/email")).toBe("not-found");
    expect(publicSiteDecision("/api/auth/sign-in/email")).toBe("not-found");
    expect(publicSiteDecision("/api/support/chat")).toBe("not-found");
    expect(publicSiteDecision("/api/host-proofs/1")).toBe("not-found");
    expect(publicSiteDecision("/api")).toBe("not-found");
    expect(publicSiteDecision("/api/health")).toBe("allow");
    expect(publicSiteDecision("/api/a")).toBe("allow");
    expect(publicSiteDecision("/api/cron/daily")).toBe("allow");
    expect(publicSiteDecision("/api/stripe/webhook")).toBe("allow");
    expect(publicSiteDecision("/api/webhooks/ncc")).toBe("allow");
  });
});

describe("isPublicSiteHost", () => {
  const hosts = ["studynest.au", "www.studynest.au"];
  it("matches the listed domains, ignoring case and port", () => {
    expect(isPublicSiteHost("studynest.au", hosts)).toBe(true);
    expect(isPublicSiteHost("WWW.StudyNest.au:443", hosts)).toBe(true);
  });
  it("leaves the private Vercel address and localhost alone", () => {
    expect(isPublicSiteHost("studynest-ten-zeta.vercel.app", hosts)).toBe(false);
    expect(isPublicSiteHost("localhost:3000", hosts)).toBe(false);
    expect(isPublicSiteHost(null, hosts)).toBe(false);
    expect(isPublicSiteHost("studynest.au", [])).toBe(false);
  });
});

describe("publicSiteHosts", () => {
  it("is empty when unset and lower-cases the list", () => {
    expect(publicSiteHosts({})).toEqual([]);
    expect(publicSiteHosts({ PUBLIC_SITE_HOSTS: "StudyNest.au, www.studynest.au" })).toEqual(["studynest.au", "www.studynest.au"]);
  });
  it("rejects something that isn't a domain", () => {
    expect(() => publicSiteHosts({ PUBLIC_SITE_HOSTS: "https://studynest.au/" })).toThrow(/PUBLIC_SITE_HOSTS/);
  });
});

describe("pre-launch switch", () => {
  afterEach(() => vi.unstubAllEnvs());
  const app = new URL("https://studynest-ten-zeta.vercel.app");

  it("is off and keeps the app address when unset", () => {
    vi.stubEnv("PUBLIC_SITE_HOSTS", "");
    expect(isPublicLaunch()).toBe(false);
    expect(marketingUrl(app).toString()).toBe("https://studynest-ten-zeta.vercel.app/");
  });

  it("is on and uses the first public domain when set", () => {
    vi.stubEnv("PUBLIC_SITE_HOSTS", "studynest.au,www.studynest.au");
    expect(isPublicLaunch()).toBe(true);
    expect(marketingUrl(app).toString()).toBe("https://studynest.au/");
  });
});
