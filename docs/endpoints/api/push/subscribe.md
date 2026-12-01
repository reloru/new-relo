# `POST /api/push/subscribe`

Store a browser push subscription.

| | |
|---|---|
| **Handler** | `subscribePush(env, sub)` (`src/push.js`), called from `routeRequest` |
| **Methods** | `POST` only |
| **CORS** | `*` |

## Request

A `PushSubscription` JSON — `{endpoint, keys}` — serialized straight from
`reg.pushManager.subscribe()`. Only `endpoint` is read; `keys` and anything
else in the body are ignored.

## SSRF guard

The cron later POSTs to whatever endpoint was stored, so **an arbitrary URL here
would be a server-side request forgery primitive**. `pushEndpointAllowed()`
allowlists real push hosts only, on an `https:` URL of at most 2,048
characters:

- `fcm.googleapis.com` exactly (until 2026-11-30 any `*.googleapis.com` host,
  including storage buckets, passed)
- `*.push.apple.com`
- `*.notify.windows.com`
- `*.push.services.mozilla.com`

Anything else is rejected 400 before it reaches KV. Do not relax this to
"any https URL".

## Checked with a wake-up, and capped

The zone's rate limit is the MCP threshold (600 a minute per IP), far above
what a real browser needs, so the store is bounded in the Worker
(2026-12-01 audit, SEC-5):

- **Wake-up first.** Before storing, the Worker sends the endpoint the same
  empty VAPID wake-up the cron sends for a warning, and stores it only if the
  push service answers 2xx. A 4xx (an endpoint the service never issued, or
  one it has dropped) is refused 400; a 5xx, a 429 or a network error is
  refused 502 so the browser can try again. The service worker answers that
  wake-up with "Crosby, TX weather alerts are on" (no severe warning in
  effect), so a new subscriber sees one confirmation, and the opt-in text on
  `/alerts` says so.
- **A cap.** `PUSH_MAX_SUBSCRIPTIONS` is 800. A new endpoint past it is
  refused 503 before any wake-up; an endpoint already stored may always
  re-subscribe. The dispatch reads each subscription from KV inside one cron
  invocation, and Cloudflare's KV limits page documents 1,000 KV operations per
  invocation (its Workers limits page, updated 2026-02, allows 10,000
  subrequests; 800 is sized on the stricter figure). The cron counts the
  store once a tick and `/api/health` reports it as `push.subscriptions`
  against `push.max`.

## Responses

| Status | Body | When |
|---|---|---|
| 200 | `{"ok": true}` | the push service accepted the wake-up; stored |
| 400 | `{"error": "invalid_subscription"}` | body unparseable, `endpoint` not a string, or host not allowlisted |
| 400 | `{"error": "subscription_rejected"}` | the push service answered the wake-up with a 4xx other than 429 |
| 500 | `{"error": "store_failed"}` | KV threw |
| 502 | `{"error": "push_service_unavailable"}` | the push service answered 5xx or 429, or could not be reached |
| 503 | `{"error": "push_unavailable"}` | `VAPID_PRIVATE_KEY` unset |
| 503 | `{"error": "subscriptions_full"}` | a new endpoint while 800 are stored |

## Storage

One KV entry per subscription under the `push:` prefix. The key is
`await pushKeyFor(endpoint)` — a hash of the endpoint — so **re-subscribing the
same device overwrites rather than duplicating**. Value: `{endpoint, added}`.

Only an anonymous endpoint and the date are stored. No personal data, no
identifier the site can tie to a person — which is what `/privacy` claims.
Until 2026-11-30 the browser's `keys` were stored as sent, unchecked and never
used (the wake-up is empty), which made this an unbounded write on a public
route (audit SEC-4). Entries written before then still hold them; nothing
reads them.

The route shares the zone's one rate-limit rule with `/mcp`: 100 requests per
10 s per IP (`docs/ops/cloudflare-zone.md`).

`pushSevereAlerts()` pages through every `push:` key with `list()`'s cursor
(one call returns at most 1,000), drops an entry whose endpoint the guard now
refuses, and prunes one the push service answers 404 or 410.
`scripts/test-push.mjs` pins the hosts, the stored shape, the paging, the
wake-up check for each push-service answer, the cap and the health count.

## Not documented publicly

Same reasoning as `vapid-key.md`.
