import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// Content-Security-Policy: the browser may load scripts, styles, fonts, images
// and data only from our own site, may not be framed by other sites, and forms
// may post only back to us. Adding any outside service (analytics, maps,
// payments) means adding its address here on purpose.
//
// Scripts: Next.js streams page data as small inline scripts. Blocking those
// needs a fresh per-request "nonce", which forces every page to be rendered on
// demand (no static pages, slower, costlier). So inline scripts are allowed,
// but scripts from any other website and eval() are not. We never render
// user-written HTML (React escapes it), which is what makes inline scripts risky.
// Revisit if Next.js adds hash support for its inline scripts (D-008).
const SCRIPT_POLICY = "script-src 'self' 'unsafe-inline'";
// The "I'm a person" check (Cloudflare Turnstile, D-031) loads a script and a small frame from
// Cloudflare, allowed only when its key is set at build time.
const CAPTCHA_ORIGIN = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? " https://challenges.cloudflare.com" : "";
const contentSecurityPolicy = [
  "default-src 'self'",
  `${SCRIPT_POLICY}${CAPTCHA_ORIGIN}${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Stock photos are shown straight from Unsplash's image servers, as Unsplash's terms require.
  "img-src 'self' blob: data: https://images.unsplash.com",
  "font-src 'self'",
  "connect-src 'self'",
  `frame-src 'self'${CAPTCHA_ORIGIN}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

// Google maps run inside a small same-origin frame (/maps/area) with Google's
// documented allowances (https://developers.google.com/maps/documentation/javascript/content-security-policy).
// A frame gets its own policy, so every other page stays strict, and client-side
// navigation can't leave a map page under the wrong policy.
const mapFramePolicy = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.googleapis.com https://*.gstatic.com *.google.com https://*.ggpht.com *.googleusercontent.com blob:",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' blob: data: https://*.googleapis.com https://*.gstatic.com *.google.com *.googleusercontent.com",
  "font-src https://fonts.gstatic.com",
  "connect-src https://*.googleapis.com *.google.com https://*.gstatic.com data: blob:",
  "frame-src *.google.com",
  "worker-src blob:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");
const mapFrameHeaders = [
  { key: "Content-Security-Policy", value: mapFramePolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

// Right-to-host documents (D-016) are opened by staff in their own tab. Browsers show
// a PDF with a built-in viewer that a page-wide "object-src 'none'" can block, so this
// one route gets a policy of its own: nothing may load except the document itself.
const proofDocumentHeaders = [
  { key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

// Security headers for every response.
const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Our pages can't be grabbed by another site's window or embedded as resources (D-048).
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
];

const nextConfig: NextConfig = {
  // Standalone output lets the same build run on Vercel now and in a Docker
  // container on AWS at launch (see docs/DEPLOYMENT.md).
  output: "standalone",
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Listing photos are shrunk in the browser to well under 1.5 MB; proof documents (D-016) can be up to 4 MB.
    serverActions: { bodySizeLimit: "5mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      // Everything except the map frame gets the strict headers.
      { source: "/((?!maps/area|maps/rooms|maps/supply|api/host-proofs/|api/student-docs/|api/income-docs/|api/careers-cv/).*)", headers: securityHeaders },
      // Private links (pay links, reference letters) and signed-in areas never go in search engines (D-063).
      { source: "/:area(pay|references|bookings|account|admin|host|student)/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/:area(account|admin|host|student)", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/maps/area", headers: mapFrameHeaders },
      { source: "/maps/rooms", headers: mapFrameHeaders },
      { source: "/maps/supply", headers: mapFrameHeaders },
      { source: "/api/host-proofs/:id", headers: proofDocumentHeaders },
      { source: "/api/student-docs/:id", headers: proofDocumentHeaders },
      { source: "/api/income-docs/:id", headers: proofDocumentHeaders },
      { source: "/api/careers-cv/:id", headers: proofDocumentHeaders },
    ];
  },
};

export default nextConfig;
