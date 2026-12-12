import { afterEach, describe, expect, it, vi } from "vitest";
import { isLoginCookie, isPublicLaunch, isPublicSiteHost, joinCta, marketingUrl, publicSiteDecision, publicSiteHosts, publicStage } from "./public-site";

describe("publicSiteDecision at the info stage", () => {
  it("serves the marketing pages and their files", () => {
    for (const path of ["/", "/about", "/hosts", "/students/", "/contact", "/careers/kitchen-hand", "/_next/static/x.js", "/brand/studynest-mark.svg", "/robots.txt", "/sitemap.xml"]) {
      expect(publicSiteDecision(path), path).toBe("allow");
    }
  });

  it("sends sign-in, sign-up, rooms and signed-in areas home", () => {
    for (const path of ["/sign-in", "/sign-up", "/email-confirmed", "/forgot-password", "/rooms", "/rooms/abc", "/admin", "/admin/enquiries", "/host", "/student", "/account", "/bookings", "/pay/t", "/references/x", "/deals", "/go/x", "/maps/area", "/aboutx"]) {
      expect(publicSiteDecision(path), path).toBe("home");
    }
  });

  it("answers 404 for login and other API routes, but not health, analytics, cron and webhooks", () => {
    for (const path of ["/api/auth/sign-up/email", "/api/auth/sign-in/email", "/api/auth/verify-email", "/api/support/chat", "/api/host-proofs/1", "/api"]) {
      expect(publicSiteDecision(path), path).toBe("not-found");
    }
    for (const path of ["/api/health", "/api/a", "/api/cron/daily", "/api/stripe/webhook", "/api/webhooks/ncc"]) {
      expect(publicSiteDecision(path), path).toBe("allow");
    }
  });
});

describe("publicSiteDecision at the signups stage", () => {
  it("opens account creation and email confirmation only", () => {
    for (const path of ["/sign-up", "/email-confirmed", "/api/auth/sign-up/email", "/api/auth/verify-email", "/"]) {
      expect(publicSiteDecision(path, "signups"), path).toBe("allow");
    }
  });
  it("keeps sign-in, password reset and the app closed", () => {
    for (const path of ["/sign-in", "/sign-in/two-factor", "/forgot-password", "/reset-password", "/account", "/student", "/host", "/admin", "/rooms"]) {
      expect(publicSiteDecision(path, "signups"), path).toBe("home");
    }
    for (const path of ["/api/auth/sign-in/email", "/api/auth/request-password-reset", "/api/auth/get-session", "/api/auth/two-factor/verify-totp"]) {
      expect(publicSiteDecision(path, "signups"), path).toBe("not-found");
    }
  });
});

describe("publicSiteDecision once open", () => {
  it("allows everything", () => {
    for (const path of ["/sign-in", "/admin", "/api/auth/sign-in/email", "/rooms"]) expect(publicSiteDecision(path, "open"), path).toBe("allow");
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

describe("publicSiteHosts and publicStage", () => {
  const hosts = { PUBLIC_SITE_HOSTS: "StudyNest.au, www.studynest.au" };
  it("reads the hosts, lower case", () => {
    expect(publicSiteHosts({})).toEqual([]);
    expect(publicSiteHosts(hosts)).toEqual(["studynest.au", "www.studynest.au"]);
  });
  it("rejects something that isn't a domain", () => {
    expect(() => publicSiteHosts({ PUBLIC_SITE_HOSTS: "https://studynest.au/" })).toThrow(/PUBLIC_SITE_HOSTS/);
  });
  it("works out the stage from the two switches", () => {
    expect(publicStage({})).toBe("open");
    expect(publicStage({ PUBLIC_SIGNUPS: "on" })).toBe("open");
    expect(publicStage(hosts)).toBe("info");
    expect(publicStage({ ...hosts, PUBLIC_SIGNUPS: "on" })).toBe("signups");
    expect(publicStage({ ...hosts, PUBLIC_LOGIN: "on" })).toBe("open");
    expect(publicStage({ ...hosts, PUBLIC_SIGNUPS: "on", PUBLIC_LOGIN: "on" })).toBe("open");
  });
  it("rejects switch values other than on or off", () => {
    expect(() => publicStage({ ...hosts, PUBLIC_LOGIN: "yes" })).toThrow(/PUBLIC_LOGIN/);
  });
});

describe("isLoginCookie", () => {
  it("matches our login cookies only", () => {
    expect(isLoginCookie("studynest.session_token")).toBe(true);
    expect(isLoginCookie("__Secure-studynest.session_token")).toBe(true);
    expect(isLoginCookie("__Secure-studynest.two_factor")).toBe(true);
    expect(isLoginCookie("maps-consent")).toBe(false);
    expect(isLoginCookie("studynest-theme")).toBe(false);
  });
});

describe("switches read from the environment", () => {
  afterEach(() => vi.unstubAllEnvs());
  const app = new URL("https://studynest-ten-zeta.vercel.app");

  it("is fully open and keeps the app address when no public host is set", () => {
    vi.stubEnv("PUBLIC_SITE_HOSTS", "");
    expect(isPublicLaunch()).toBe(false);
    expect(joinCta().href).toBe("/sign-up");
    expect(marketingUrl(app).toString()).toBe("https://studynest-ten-zeta.vercel.app/");
  });

  it("offers Register Your Interest at the info stage and uses the public domain", () => {
    vi.stubEnv("PUBLIC_SITE_HOSTS", "studynest.au,www.studynest.au");
    vi.stubEnv("PUBLIC_SIGNUPS", "off");
    vi.stubEnv("PUBLIC_LOGIN", "off");
    expect(isPublicLaunch()).toBe(true);
    expect(joinCta()).toEqual({ href: "/contact", label: "Register Your Interest" });
    expect(marketingUrl(app).toString()).toBe("https://studynest.au/");
  });

  it("offers account creation once sign-ups open", () => {
    vi.stubEnv("PUBLIC_SITE_HOSTS", "studynest.au");
    vi.stubEnv("PUBLIC_SIGNUPS", "on");
    vi.stubEnv("PUBLIC_LOGIN", "off");
    expect(isPublicLaunch()).toBe(true);
    expect(joinCta()).toEqual({ href: "/sign-up", label: "Create a Free Account" });
  });
});
