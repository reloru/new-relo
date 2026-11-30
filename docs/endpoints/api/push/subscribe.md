# `POST /api/push/subscribe`

Store a browser push subscription.

| | |
|---|---|
| **Handler** | inline in `routeRequest` |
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

## Responses

| Status | Body | When |
|---|---|---|
| 200 | `{"ok": true}` | stored |
| 400 | `{"error": "invalid_subscription"}` | body unparseable, `endpoint` not a string, or host not allowlisted |
| 500 | `{"error": "store_failed"}` | KV write threw |
| 503 | `{"error": "push_unavailable"}` | `VAPID_PRIVATE_KEY` unset |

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
`scripts/test-push.mjs` pins the hosts, the stored shape and the paging.

## Not documented publicly

Same reasoning as `vapid-key.md`.
