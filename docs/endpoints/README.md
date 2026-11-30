# docs/endpoints/

Current expected state for every route that is **not** a content page. Page state
lives in `docs/pages/`. No history — see `docs/README.md`.

## Every response

The exported `fetch()` wrapper stamps these on **every** response, including
errors, 304s and images:

```
strict-transport-security: max-age=63072000; includeSubDomains
x-frame-options: SAMEORIGIN
content-security-policy: <computed once per isolate>
cross-origin-opener-policy: same-origin
x-content-type-options: nosniff
referrer-policy: strict-origin-when-cross-origin
permissions-policy: geolocation=(), camera=(), microphone=(), browsing-topics=()
```

Paths in `PAGE_PATHS` additionally get `Link: …; rel="canonical"`. Every route in
this directory is outside `PAGE_PATHS` and gets no canonical **except `/mcp`**,
which is in it: `PAGE_PATHS` matches on pathname, not method, so a `POST /mcp`
JSON-RPC response carries `Link: <https://crosbynews.com/mcp>; rel="canonical"`
too (inert for MCP clients). `/es/mcp` is in it as well, but that one is a page —
see `docs/pages/mcp.md`.

Content pages and every other GET-only route are **GET/HEAD only**
(`READ_ONLY_PATHS` in `src/index.js`): any other method gets a 405 with
`Allow: GET, HEAD`, stamped with the same headers as everything else. Under
`/api/` the header reads `GET, HEAD, OPTIONS`, because the router answers the
CORS preflight there with 204. Until 2026-11-30 this covered only the pages,
and `DELETE /api/health` or `POST /llms.txt` returned 200 (audit LIVE-1).
Exempt, with their own method handling: the two `/mcp` paths (`POST /mcp` is
the protocol, `/es/mcp` answers non-GET/HEAD with 404), `/mcp/server-card` and
`/.well-known/ai-catalog.json` (their own preflight and 405), and the four POST
endpoints `/api/push/subscribe|unsubscribe` and `/api/news/delete|restore`.
An unknown path 404s whatever the method.

HSTS is also set at the Cloudflare zone edge, so it lands on edge-generated
responses the Worker never sees (notably the `www` → apex 301). Cloudflare
de-dupes, leaving one header — the zone's. Neither copy carries `preload`; the
site is deliberately not on the HSTS preload list (`docs/ops/cloudflare-zone.md`).

## File map

Files mirror route paths. Where one handler serves several paths, they share a
file.

| File | Route(s) |
|---|---|
| `api/*.md` | the ten public data APIs plus `/api/health` |
| `api/news/{delete,restore}.md` | the admin nuke endpoints |
| `api/mcp-usage.md` | `GET /api/mcp-usage` — aggregate MCP usage counters, owner-only |
| `api/site-usage.md` | `GET /api/site-usage` — aggregate page-request counts, owner-only |
| `api/push/*.md` | the Web Push endpoints |
| `mcp.md` | `POST /mcp` — the JSON-RPC transport (`GET /mcp` is `docs/pages/mcp.md`) |
| `mcp/server-card.md` | `GET /mcp/server-card` — the SEP-2127 MCP Server Card |
| `openapi.json.md` | `/openapi.json` |
| `robots.txt.md`, `llms.txt.md`, `sitemap.xml.md` | discovery files |
| `alerts.xml.md`, `news.xml.md` | the RSS feeds |
| `sw.js.md`, `manifest.json.md`, `app-icons.md` | the PWA surface |
| `app-icons.md` | `/favicon.ico`, `/favicon-32.png`, `/icon-192.png`, `/icon-512.png`, `/icon-maskable-512.png`, `/apple-touch-icon.png` (+ `-precomposed`), `/og-image.png`, `/notification-badge.png` — PNG files served by Workers static assets |
| `badge.svg.md` | the hotlinkable weather badge |
| `radar-image.md` | the KHGX radar proxy |
| `icons.md` | the `/icons/*` NWS icon proxy |
| `.well-known/*.md` | security.txt, api-catalog, ai-catalog.json, the older MCP server card, agent skills |

## Language

**Every route here is English-only** and carries no `/es` prefix. The `/es`
mapping in `routeRequest` happens *after* all of these have matched, so they are
structurally out of reach of it. The one exception is a page, not an endpoint:
`/es/mcp` (see `docs/pages/mcp.md`).

## CORS

`OPTIONS` to any `/api/*` path gets a 204 preflight allowing `GET, OPTIONS` with
`access-control-max-age: 86400`.

The ten public data APIs, `/api/health`, `/api/push/*`, and the discovery files
send `access-control-allow-origin: *`. **`/api/news/delete`,
`/api/news/restore`, `/api/mcp-usage` and `/api/site-usage` deliberately do
not** — they are same-origin only. All four are the secret-gated owner surfaces.
