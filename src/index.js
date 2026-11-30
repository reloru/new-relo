// crosbynews.com — Crosby, TX weather, served from the edge.
//
// This file is the entry point wrangler.jsonc resolves via `main`. It holds
// only the two Worker handlers and the response wrapper: the route table is
// src/router.js and the cron is src/cron.js.
//
// fetch():     dispatch, then stamp every response with the security headers
//              and — for every content path — the canonical Link header.
// scheduled(): refresh the cron-owned KV keys.

import { SITE } from "./config.js";
import { contentSecurityPolicy } from "./discovery.js";
import { routeRequest } from "./router.js";
import { PAGE_PATHS, ENDPOINTS } from "./registry.js";
import { recordHit } from "./metrics.js";
import { scheduled } from "./cron.js";

// PAGE_PATHS (registry.js) is every content path in both languages. The
// wrapper below stamps those responses with `Link: rel="canonical"`, so the
// content-negotiated `?format=md` variants consolidate onto one URL for
// crawlers that read the HTTP layer (reinforcing the in-HTML canonical link).
export { PAGE_PATHS };

// The two `/mcp` paths live in PAGE_PATHS for the canonical Link header, but
// they are NOT read-only documents and keep their own method handling in the
// router: POST /mcp is the JSON-RPC protocol itself, and /es/mcp answers
// anything other than GET/HEAD with a 404 that /developers documents in both
// languages. Everything else in PAGE_PATHS is a document — see below.
const MCP_PATHS = new Set(["/mcp", "/es/mcp"]);

// Every other known route serves a document, a feed or JSON, and answers any
// method but GET and HEAD with 405 (OPTIONS too on /api/*, whose CORS
// preflight the router answers). Until 2026-11-30 only the content pages did:
// DELETE /api/health or POST /llms.txt got a 200 and the normal body, while
// /icons/* and the discovery documents already said 405. These routes handle
// their own methods and are left out: POST /mcp and /es/mcp (above), the two
// discovery documents with their own CORS preflight, and the four POST
// endpoints. Unknown paths still 404 whatever the method.
const OWN_METHODS = new Set([
  ...MCP_PATHS,
  "/mcp/server-card",
  "/.well-known/ai-catalog.json",
  "/api/push/subscribe",
  "/api/push/unsubscribe",
  "/api/news/delete",
  "/api/news/restore",
]);
export const READ_ONLY_PATHS = new Set(
  [
    ...PAGE_PATHS,
    ...ENDPOINTS.map((e) => e.path),
    "/robots.txt",
    "/manifest.json",
    "/sw.js",
    "/radar-image",
    "/api/push/vapid-key",
    "/api/site-usage",
    "/api/mcp-usage",
    "/.well-known/mcp/server-card.json",
    "/.well-known/agent-skills/index.json",
    "/.well-known/agent-skills/crosby-weather/SKILL.md",
  ].filter((p) => !OWN_METHODS.has(p))
);

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    // Content pages are documents: they read KV and render, and no method other
    // than GET/HEAD means anything to them. They used to answer PUT/DELETE/PATCH
    // with a 200 and the full page, while /icons/* already 405ed — same site,
    // two answers. Nothing was at risk (no page mutates state, and Cloudflare
    // does not cache a non-GET), so this is about saying so honestly.
    const api = pathname.startsWith("/api/");
    const allowed = request.method === "GET" || request.method === "HEAD" || (api && request.method === "OPTIONS");
    const resp = READ_ONLY_PATHS.has(pathname) && !allowed
      ? new Response("Method Not Allowed", {
          status: 405,
          headers: { allow: api ? "GET, HEAD, OPTIONS" : "GET, HEAD", "content-type": "text/plain; charset=utf-8" },
        })
      : await routeRequest(request, env, ctx);
    const r = new Response(resp.body, resp);
    // The zone edge also sets HSTS and its copy is the one browsers receive; this
    // line is the fallback for zone HSTS being switched off. No `preload`: the
    // site is deliberately not on the HSTS preload list, and hstspreload.org
    // treats a header carrying `preload` as a request for inclusion that anyone
    // may submit. Decision and reasons: docs/ops/cloudflare-zone.md.
    r.headers.set("strict-transport-security", "max-age=63072000; includeSubDomains");
    r.headers.set("x-frame-options", "SAMEORIGIN");
    r.headers.set("content-security-policy", await contentSecurityPolicy());
    r.headers.set("cross-origin-opener-policy", "same-origin");
    // Every response declares its content-type accurately, so forbid sniffing.
    r.headers.set("x-content-type-options", "nosniff");
    r.headers.set("referrer-policy", "strict-origin-when-cross-origin");
    // No page uses these browser features; browsing-topics opts out of the
    // Topics API, matching the site's no-trackers stance.
    r.headers.set("permissions-policy", "geolocation=(), camera=(), microphone=(), browsing-topics=()");
    // Reinforce the https canonical at the HTTP layer for the content pages, so
    // ?format=md variants (and any http→https confusion) consolidate onto one URL.
    if (PAGE_PATHS.has(pathname)) {
      const canonical = `<${SITE}${pathname}>; rel="canonical"`;
      const existing = r.headers.get("link");
      r.headers.set("link", existing ? `${existing}, ${canonical}` : canonical);
    }
    // Aggregate page-request counts (src/metrics.js). Not awaited and cannot
    // throw: the response never waits on, or is affected by, bookkeeping.
    recordHit(request, r.status, env, ctx);
    return r;
  },

  scheduled,
};
