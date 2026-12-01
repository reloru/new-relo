# `/api/*` — shared contract

The ten public data endpoints share this contract. Each endpoint's own file
records only what differs: its loader, its response shape and its cache TTL.

Public, unauthenticated, no rate limits, CORS `*`. English-only.

## Request

`GET` (and `HEAD`). `OPTIONS` gets a 204 preflight from the shared branch in
`routeRequest`, allowing `GET, OPTIONS`, `access-control-max-age: 86400`.

No query parameters are read by any of them.

## Conditional GET

All ten go through `serveApi()` (`src/router.js`), which serializes the body
first and validates against it, as the pages do:

- **ETag** — weak, `W/"<SHA-1 of the body, base64>"` (`bodyEtag()`). Right by
  construction: anything that changes the bytes, including `current` moving
  with the clock or a deploy that changes the shape, changes the ETag.
- **No Last-Modified.** Bodies move with the clock (`current`, the upcoming
  school list) as well as with the cached entry's `updated`, so no instant
  dates them, and `If-Modified-Since` is not evaluated. Until 2026-12-01 the
  header was sent and never honoured (audit LIVE-4).
- A matching `If-None-Match` (or `*`) returns a **body-less 304** carrying the
  same headers.

Until 2026-11-30 the ETag was built from the entry's `updated` stamp (a
"seed"). While an upstream was down the stamp stood still, so a client
revalidating `/api/weather` was told 304 for hours as `current` moved on
(audit API-3). Hashing about 15 KB per request costs well under a
millisecond. `test-freshness` checks a 304 on every endpoint and a new ETag
for a changed body under the same stamp.

## Response headers

```
content-type: application/json; charset=utf-8
access-control-allow-origin: *
cache-control: public, max-age=<per endpoint>
link: <https://crosbynews.com/openapi.json>; rel="service-desc"; type="application/json"
etag: W/"…"
```

`/api/weather` additionally sends `x-cache` (`hit`, `miss-warmed`, or
`miss-warmfail`).

## Errors

A loader throw returns **502** with

```json
{ "error": "unavailable", "message": "<err.message>" }
```

and CORS, but no ETag. `/api/weather` uses `"upstream_unavailable"` instead of
`"unavailable"`; the shape is otherwise identical.

Note that these endpoints surface `err.message` to the caller. That is
intentional for a debuggable public API and is a different judgement from
`renderError`, which does the same on HTML pages where it is not intentional
(`docs/audit/2026-07-30-state.md`, finding 1).

## Documented in

- `/openapi.json` — all ten plus `/api/health` (which documents only `200` — it reports facts, not a verdict)
- `/.well-known/api-catalog` — all ten, each with `service-desc`, `service-doc`
  and a `status` link to `/api/health`
- `/llms.txt` — all ten
- `README.md` and `/developers` — all ten

Adding a public API endpoint means adding it to all of those, plus an MCP tool if
it warrants one, plus a file here.
