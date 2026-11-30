# `/privacy` — privacy policy

No cookies, no trackers, no personal data. Details on logging, third-party data
sources, analytics, and push notifications.

| | |
|---|---|
| **Handlers** | `privacyHtml(lang)` / `privacyMarkdown(lang)` — `src/pages/privacy.js` |
| **Content** | `PRIVACY` / `PRIVACY_ES` objects |
| **Route** | `PAGE_HANDLERS["/privacy"]` (`src/router.js`) |
| **Spanish** | `/es/privacy` |
| **Cache** | `public, max-age=3600` |
| **Negotiation** | `Accept: text/markdown` or `?format=md`; `Vary: Accept` |

The content objects and the renderers now live together in `src/pages/privacy.js`.
They were split across the old file — the objects filed inside the About-page
region, hundreds of lines from the renderers reading them — which the
decomposition reunited.

## Content blocks

Static, from the `PRIVACY` object. Sections cover:

- No cookies, no trackers, no accounts, no personal data collected
- Third-party data sources — requests go to *us*, and we fetch upstream
  server-side, so the visitor's browser never contacts NWS, EPA, USGS, TranStar
  or the rest
- "Analytics and page counts" — **there is no analytics script at all**, and the
  section says so. It then discloses the server-side page-request totals
  (`src/metrics.js`): the five things a total is keyed by, that no IP address,
  user-agent string, referring address, search term, cookie or identifier is
  stored, that there is no per-request record, and the 13-month retention. It
  ends by naming Cloudflare's ordinary server-side request logging. **This
  section is a claim about the `hits` table** and is pinned by
  `scripts/test-site-metrics.mjs`; full detail in `docs/ops/analytics.md`.
  Adding a browser-side vendor would mean changing this section, the matching
  `/about` block, and the CSP together — the claim and the code must move as one
  The list names every upstream a page or MCP tool reads, including the Texas
  A&M Forest Service (burn ban)
- **Push notifications** — only an anonymous push subscription is stored, no
  message content travels through it, and it is deletable at any time
- **MCP server for AI assistants** — what `POST /mcp` receives (the tool
  request only; arguments never stored), what it counts (method, tool,
  outcome, elapsed time, client name — aggregate), retention (shards expire
  within 6h, daily totals 90 days, then monthly totals), no sharing, and that
  the assistant's own handling of the conversation is its provider's policy.
  This is the privacy policy URL in the Anthropic directory submission, so it
  must stay true to `src/mcp/metrics.js` (`SHARD_TTL_S`, `RETAIN_DAYS`) — change
  the page with the code, in both languages

The push section must stay accurate against the actual storage: one KV entry per
subscription under the `push:` prefix, value `{endpoint, added}` (the browser's keys are not kept since 2026-11-30; the page says "only that address and the date"), keyed by
a hash of the endpoint. The wake-up the cron sends is **payload-less** — the
service worker composes the notification locally from `/api/weather` — so no
message content is transmitted, which is exactly what the policy claims.

## Canonical & sitemap

- Canonical `https://crosbynews.com/privacy` · Spanish `/es/privacy`
- `hreflangTags("/privacy")`
- In `PAGE_PATHS` → `Link: rel="canonical"`
- `sitemap.xml`: yes — `changefreq: monthly`, `priority: 0.3`, no `lastmod`

## Meta

- Title from `PRIVACY.title` — Crosby, TX Weather / Clima de Crosby, TX
- Description from `PRIVACY.description`
- OG title/description/type/url
- JSON-LD: `JSONLD_SITE` + `jsonldPrivacy(lang)` (`WebPage`)
- `sharedHead(lang)` (`src/seo.js`): viewport, `theme-color` `#0b3d61`, `og:site_name`, `og:locale` (`en_US` or `es_MX`, the other as `og:locale:alternate`), absolute `og:image` (`/og-image.png`, 512×512 PNG with type/width/height/alt), `twitter:card`, PNG tab icons, inline 180px PNG `apple-touch-icon`, `<link rel="manifest">`

## CSP

No inline script. As of 2026-08-19 the sitewide policy allows **no third-party
script origin at all** — the `static.cloudflareinsights.com` / `cloudflareinsights.com`
allowances were removed when Web Analytics was deleted at the zone.

## Locale

Fully translated via `PRIVACY_ES`, hand-written. Both objects must stay
structurally parallel.

## Inbound links

Not in the topbar. Linked from `/about`, the shared footer, `/sitemap`, and
`llms.txt`.
