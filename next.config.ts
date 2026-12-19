import type { NextConfig } from "next";
import { WHATSAPP_COMMUNITY_URL } from "./src/lib/whatsapp";

// Baseline protections for every response. HSTS is production-only: browsers
// key it per-host, so emitting it from https://localhost:3001 would force
// HTTPS for every other local dev server on the `localhost` hostname.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  // No part of the app is framed.
  { key: "X-Frame-Options", value: "DENY" },
  // Directives that cannot affect scripts, styles, images, media, workers or
  // connections (ImageKit, MapLibre/CARTO, Strava, Vercel keep working):
  // no framing (modern XFO), no <base> hijack, no plugins.
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactCompiler: true,
  // Studio designs are drawn on the server with these font files
  // (src/lib/studio/render.tsx reads them at runtime).
  outputFileTracingIncludes: {
    "/admin/**": ["./src/assets/fonts/**"],
  },
  experimental: {
    // Keep pages the browser already visited for 30 s, so going back and forth
    // (admin sections, the profile) answers from memory. Server actions that
    // call revalidatePath (every admin save) clear it at once. Default is 0.
    staleTimes: { dynamic: 30 },
    serverActions: {
      // Admin event form uploads GPX routes (≤ 4 MB, the event-routes bucket
      // limit). Default is 1 MB; Vercel's request cap is ~4.5 MB.
      bodySizeLimit: "4.5mb",
    },
  },
  redirects() {
    return [
      // yasrise.run is the one canonical domain (src/lib/site.ts). The www
      // host is meant to be redirected by Vercel's domain settings; this
      // catches it if www is ever attached to the project without that.
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.yasrise.run" }],
        destination: "https://yasrise.run/:path*",
        permanent: true,
      },
      // Renamed events keep their old links working (shared before the rename).
      {
        source: "/events/run-balance-coffee-20261128",
        destination: "/events/run-technique-coffee-20261128",
        permanent: true,
      },
      // A short link to the WhatsApp community for Markdown (event bodies,
      // journal posts), so the invite URL lives only in src/lib/whatsapp.ts.
      // Temporary, so a new invite link takes effect at once.
      { source: "/whatsapp", destination: WHATSAPP_COMMUNITY_URL, permanent: false },
    ];
  },
  headers() {
    const headers = [...securityHeaders];
    if (process.env.NODE_ENV === "production") {
      headers.push({
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains",
      });
    }
    return [
      { source: "/:path*", headers },
      // Admin pages may use the microphone (the Agent's voice notes). The
      // browser still asks the admin first; the last matching entry wins.
      {
        source: "/admin/:path*",
        headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), browsing-topics=()" }],
      },
    ];
  },
};

export default nextConfig;
