# `GET /alerts.xml`

Active NWS alerts as an RSS 2.0 feed. The no-accounts, no-tracking notification
channel: a feed reader gets storm alerts without the site knowing who they are.

| | |
|---|---|
| **Builder** | `alertsRss(data)` (`src/features/alerts.js`) |
| **Loader** | `loadWeather(env)` → `weather` KV |
| **Content-type** | `application/rss+xml; charset=utf-8` |
| **Cache** | `public, max-age=300` |
| **Conditional GET** | `revalidated()` (`src/router.js`): weak ETag, a SHA-1 digest of the body; no `Last-Modified`. Until 2026-12-01 the ETag was `W/"<data.updated>"`, so a template change revalidated as 304 until the next data write (audit API-4) |
| **Language** | English-only, like the API. No `/es` variant. |

## Feed shape

- The channel carries `<atom:link href="https://crosbynews.com/alerts.xml" rel="self" type="application/rss+xml"/>` (namespace `xmlns:atom` on `<rss>`), the RSS Advisory Board's best practice; feed validators warn without it
- `guid` = the NWS alert URN, so a reader dedupes on the alert's own identity
- `ttl` 15, matching the cron cadence
- **An empty channel is the normal all-clear state**, not an error. The feed
  always renders; it just has no items.

## Errors

A `loadWeather` throw returns **502** with the plain-text body
`Feed temporarily unavailable` — not an RSS document. Feed readers treat a 502
as retry-later, which is the intended behavior.

## Advertised by

`<link rel="alternate" type="application/rss+xml">` on `/alerts` in both
languages, `llms.txt`'s `## Optional` section, and the `/sitemap` page.
