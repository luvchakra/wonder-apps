import type { NextConfig } from "next";
import { FILES_HOST } from "./src/content/files-host";

// Pages only: /api routes set their own headers (the newsletter preview frames itself with its own CSP).
// No 'unsafe-eval'; inline scripts stay allowed for Next's hydration payload. No global
// Cross-Origin-Resource-Policy, because newsletter emails load images from the site.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// These workers, for removing backgrounds, sharpening photos and reading text in them, may compile WebAssembly; the pages may not.
const workerCsp = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'";

// The founder's upload page sends videos from the browser straight to YouTube, so they never pass through this site.
const uploadCsp = csp.replace("connect-src 'self'", "connect-src 'self' https://www.googleapis.com");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  // The picture library stays out of the server functions: hosting resizes pictures itself, and the library was 45 of
  // each function's 53 MB, stored again with every release (docs/operations.md, Usage).
  outputFileTracingExcludes: { "/*": ["./node_modules/sharp/**/*", "./node_modules/@img/**/*"] },
  async headers() {
    return [
      { source: "/((?!api/).*)", headers: securityHeaders },
      { source: "/dashboard/marketing/upload", headers: [{ key: "Content-Security-Policy", value: uploadCsp }] },
      { source: "/cutout/worker.mjs", headers: [{ key: "Content-Security-Policy", value: `${workerCsp} ${FILES_HOST}` }] },
      // Cut off from other sites, so the browser lets Remove background use several processor cores.
      { source: "/tools/remove-background", headers: [{ key: "Cross-Origin-Embedder-Policy", value: "require-corp" }] },
      { source: "/cutout/:path*", headers: [{ key: "Cross-Origin-Embedder-Policy", value: "require-corp" }] },
      { source: "/sharpen/worker.mjs", headers: [{ key: "Content-Security-Policy", value: workerCsp }] },
      // Its speech model is too large for this site, so this worker may also fetch from our file host.
      { source: "/listen/worker.mjs", headers: [{ key: "Content-Security-Policy", value: `${workerCsp} ${FILES_HOST}` }] },
      { source: "/reader/worker.js", headers: [{ key: "Content-Security-Policy", value: workerCsp }] },
      // The applicant's status link carries a private token: never pass it on as a referrer.
      { source: "/careers/status", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      // So does the link in a ticket email.
      { source: "/ticket-answer", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/_next/static/:path*", headers: [{ key: "Cross-Origin-Resource-Policy", value: "same-origin" }] },
    ];
  },
  async redirects() {
    return [
      // WonderJobs moved from jobs. to works.; jobs. points at this project only to forward old links to the
      // same page there. Keep this rule first, so no page of this site is ever served on that address.
      {
        source: "/:path*",
        has: [{ type: "host", value: "jobs\\.wonderapps\\.biz" }],
        destination: "https://works.wonderapps.biz/:path*",
        permanent: true,
      },
      { source: "/tools", destination: "/#tools", permanent: false },
      // WonderAgent was renamed WonderID on 2026-09-26; keep links already shared with investors working.
      { source: "/startups/wonderagent", destination: "/startups/wonderid", permanent: true },
      { source: "/dashboard/wonderjobs/:path*", destination: "/dashboard/wonderworks/:path*", permanent: true },
      { source: "/dashboard/development/wonderjobs", destination: "/dashboard/development/wonderworks", permanent: true },
      { source: "/startups/wonderjobs", destination: "/startups/wonderworks", permanent: true },
      { source: "/decks/wonderjobs-investor-deck.pdf", destination: "/decks/wonderworks-investor-deck.pdf", permanent: true },
    ];
  },
};

export default nextConfig;
