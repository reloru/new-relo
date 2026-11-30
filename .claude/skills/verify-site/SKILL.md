---
name: verify-site
description: Health-check the live crosbynews.com deploy with curl — every content page in BOTH languages returns 200 and is substantive, security headers present, canonical redirects are one hop, markdown negotiation works, unknown paths 404. Run after a deploy.
argument-hint: "[base-url]  (optional, defaults to https://crosbynews.com)"
allowed-tools: Bash(curl *)
---

# Verify the live site

Confirm the deployed site is healthy. Use the base URL in `$ARGUMENTS` if one was
given, otherwise `https://crosbynews.com`. Run the checks below with `curl`, then
report a compact PASS/FAIL table. For anything that FAILs, quote the actual
status/header so it's actionable.

**Deploys land in ~10–40s but take 1–2 minutes to reach every edge.** A single
curl can be served by a colo still running the PREVIOUS Worker version, and a
`?cb=` cache-buster does NOT help — this is version propagation, not caching.
When checking that a specific change went live, sample ~8 times and require
agreement before reporting either way:

```bash
for i in $(seq 1 8); do curl -s "$BASE$PATH?cb=$RANDOM-$i" | grep -c "$MARKER"; done
```

Measured 2026-08-05: 7/8 new, 1/8 old, persisting ~2 minutes past a green deploy
job. Report a mixed sample as "still propagating", never as a failure.

## 1. Routes return 200 — **both languages, every page**

**Sweep every content page in BOTH languages. Not a spot-check.** Roughly half
the site's render branches never execute under `lang="en"`, so an English-only
pass proves nothing about `/es`. This is not hypothetical: `/es/hourly` served a
502 in production across two deploys because `features/hourly.js` referenced
`ES_NWS_NOTE`, which only the Spanish branch reaches, and the checklist here said
"`/es` (Spanish spot-check)" — so `/es` was green while `/es/hourly` was down.

**Take the page list from the live `/sitemap.xml`, never from a list written
here.** It is generated from `src/registry.js` and holds every page in both
languages (the gauge pages under `/water/…` included), so it cannot fall behind
the way a hand-kept list did. Send a bot-labelled User-Agent so verification is
counted as automated traffic, not as browser visits:

```bash
UA='Mozilla/5.0 (compatible; CrosbyNewsVerifyBot/1.0; +https://crosbynews.com/)'
for u in $(curl -s -A "$UA" "$BASE/sitemap.xml" | grep -o '<loc>[^<]*' | cut -c6-); do
  printf '%s %s\n' "$(curl -s -A "$UA" -H 'Accept: text/html' -o /tmp/p -w '%{http_code}' "$u")" "$u"
  grep -q '<h1' /tmp/p || echo "  no <h1>: $u"
done
```

(`/es` is the Spanish hub, not `/es/`.)

Non-page routes: `/robots.txt`, `/sitemap.xml`, `/llms.txt`,
`/api/weather`, `/api/health`, `/api/news`, `/api/calendar`, `/api/water`,
`/api/fishing`, `/api/tropics`, `/api/pollen`, `/api/burn-ban`, `/api/air`, `/api/traffic`,
`/alerts.xml`, `/news.xml`, `/badge.svg`,
`/manifest.json`, `/sw.js`, the icon files (`/favicon.ico`, `/favicon-32.png`,
`/icon-192.png`, `/icon-512.png`, `/icon-maskable-512.png`,
`/apple-touch-icon.png`, `/apple-touch-icon-precomposed.png`, `/og-image.png`,
`/notification-badge.png` — all `image/png` except the ICO, served from
Workers static assets), `/radar-image`,
`/.well-known/api-catalog`, `/openapi.json`, `/.well-known/security.txt`,
`/.well-known/mcp/server-card.json`, `/mcp/server-card`, `/.well-known/ai-catalog.json`, `/.well-known/agent-skills/index.json`,
`/.well-known/agent-skills/crosby-weather/SKILL.md`.

`/mcp` matters more than its position suggests — it is the published MCP Registry
listing, the most externally depended-on route on the site. `SKILL.md` matters
because `/.well-known/agent-skills/index.json` publishes its SHA-256; a
regression there breaks a documented digest silently.

```bash
for p in / /weather /hourly … /es /es/weather /es/hourly … ; do
  printf "%s  %s\n" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE$p")" "$p"
done | grep -v '^200' || echo "all 200"
```

**`/api/health` always returns 200** — it reports facts, not a verdict, so its
status code says only that the Worker answered. The findings are in the body:

```bash
curl -s "$BASE/api/health" | python3 -m json.tool
```

Timestamps are Central and human-readable; each is paired with an `hoursSince*`
number, which is what to actually check:

```bash
curl -s "$BASE/api/health" | python3 -c "
import sys,json
d=json.load(sys.stdin)
print('cron', d['hoursSinceCronRun'], 'h ago')
for k,v in d['feeds'].items():
    print(f\"{k:9} attempt={v['hoursSinceAttempt']}h ok={v['ok']} changed={v['hoursSinceChange']}h\", v.get('error',''))
"
```

Report anything off:

- `ok: false` — that upstream failed at its last refresh attempt. The `error`
  field says why.
- `hoursSinceCronRun` well past **0.25** — the cron itself has stopped. Check
  this first: it explains every other field at once.
- `hoursSinceAttempt` large for `weather`/`air`/`uv`/`water`/`fishing`/`traffic`/`burnban`
  (every tick, so expect ≤0.25) means that feed stopped being attempted.
  `air` and `uv` are attempted with `weather` and stored inside its entry, but
  report their own `ok` and content changes.
  `calendar` (~24h), `tropics` (~1h), `pollen`
  (weekday mornings only) are throttled, so lagging is
  normal for them; `news` is `null` by design (written out-of-band).
- **`hoursSinceChange` >> `hoursSinceAttempt`** — the important one. Refreshes
  are succeeding while the content sits frozen, which is exactly how `/pollen`
  served a three-day-old count with every other signal green. There is no single
  threshold; judge it against how often that feed's data genuinely moves — hours
  for weather/water/traffic, a day for pollen and burn-ban status, longer for
  calendar and a quiet tropics basin. `news` legitimately goes quiet in a small town.

**Also assert each page is substantive, not just 200.** A page that renders but
lost its data reads as healthy on status alone:

```bash
curl -s "$BASE$p" | wc -c    # content pages are >2KB; a bare error page is far smaller
```

## 2. Security + negotiation headers on `/`
`curl -sI "$BASE/"` and confirm each header is present:
- `strict-transport-security`
- `x-frame-options`
- `content-security-policy`
- `x-content-type-options: nosniff`
- `referrer-policy`
- `permissions-policy`
- `vary: Accept`
- `link:` (advertises the markdown alternate, sitemap, api-catalog, ai-catalog, openapi)

And confirm the edge adds nothing the Worker did not send. Since 2026-11-30
the zone has Network Error Logging, Speed Brain and the three HTML rewriters
off (`docs/ops/cloudflare-zone.md`), so these must print nothing:

```bash
curl -s -A "$UA" -D - -o /dev/null "$BASE/" | tr -d '\r' | grep -i -E '^(nel|report-to|speculation-rules):'
```

After any zone change, also compare one page's bytes for a browser and for
the bot (this one request counts as a browser visit):

```bash
BUA='Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
cmp <(curl -s -A "$UA" -H 'Accept: text/html' "$BASE/contact") <(curl -s -A "$BUA" -H 'Accept: text/html' "$BASE/contact") && echo identical
```

## 3. Canonicalization — ONE hop each
Without following redirects (`curl -sI`), each variant must `301` straight to the
apex `https://crosbynews.com/...` (query string preserved) in a single hop. Read
the `location:` header:
- `http://crosbynews.com/`      → `https://crosbynews.com/`
- `https://www.crosbynews.com/` → `https://crosbynews.com/`
- `http://www.crosbynews.com/`  → `https://crosbynews.com/`  (still one hop)

`https://crosbynews.com/` itself must NOT redirect (expect `200`).

**`http://www` false-fails from a session.** Plain-HTTP requests to
`www.crosbynews.com` intermittently return a `503` with no `cf-ray`/`server:
cloudflare` header — that's the sandbox's outbound proxy failing to relay, not
the site (measured 2026-07-28: ~6 of 8 attempts, while `http://` apex was 12/12
and `https://www` 6/6 clean, and a GET that does get through returns
Cloudflare's real `301` page). Don't report it as a redirect regression. Re-run,
confirm the same path over `https://www`, or check from outside the sandbox.

**Parsing gotcha in this environment:** `curl -sI` here returns an extra
`HTTP/1.1 200 Connection Established` CONNECT line before the real response
(the session's outbound HTTPS proxy inserts it), so naively taking the first
`HTTP/...` line reads that CONNECT line's `200`, not the actual status — a
real `301` can misread as `200`. Skip it explicitly:
`grep "^HTTP" | grep -v "Connection Established" | head -1`. Also strip the
header value's trailing `\r` before an exact string comparison (`| tr -d
'\r'`) — curl includes it raw, so `[ "$location" = "..." ]` silently fails
even when the printed values look identical. Simplest fix: prefer
`curl -s -o /dev/null -w "%{http_code}"` (as in check 1) over parsing `-sI`
output when you only need the status code — it isn't affected by the CONNECT
line at all.

## 4. Markdown content-negotiation
`/` should return markdown (not HTML) when asked two ways:
- `curl -s "$BASE/?format=md" | head`
- `curl -s -H "Accept: text/markdown" "$BASE/" | head`

## 5. Unknown path 404s
```bash
curl -s -o /dev/null -w "%{http_code}\n" "$BASE/this-path-does-not-exist"   # expect 404 (plain text)
curl -s -A "$UA" -H 'Accept: text/html' "$BASE/es/nope" | grep -c 'Página no encontrada'   # 1: the HTML 404
```

## 6. Pages and GET-only routes are GET/HEAD only — and the `/mcp` paths are not

Content pages and every other GET-only route (`READ_ONLY_PATHS` in
`src/index.js`: the API, feeds, discovery files, `/robots.txt`, `/sw.js`…)
answer any other method with **405**: `Allow: GET, HEAD`, or
`GET, HEAD, OPTIONS` under `/api/`, whose CORS preflight still answers 204. The
exemptions matter more than the rule: `POST /mcp` is the JSON-RPC protocol and
must keep working, and `POST /es/mcp` must keep answering **404**, which
`/developers` documents in both languages. A guard that swallowed either would
break the site's most externally depended-on route while every page still looked
fine.

```bash
curl -s -o /dev/null -w "%{http_code} PUT /weather\n"    -X PUT    "$BASE/weather"    # 405
curl -s -o /dev/null -w "%{http_code} DELETE /es\n"      -X DELETE "$BASE/es"         # 405
curl -s -o /dev/null -w "%{http_code} POST /unknown\n"   -X POST   "$BASE/nope"       # 404, NOT 405
for p in /api/health /llms.txt /robots.txt /openapi.json /alerts.xml /sw.js /sitemap.xml; do
  curl -s -o /dev/null -w "%{http_code} DELETE $p\n" -X DELETE "$BASE$p"; done              # 405 each
curl -s -o /dev/null -w "%{http_code} OPTIONS /api/weather\n" -X OPTIONS "$BASE/api/weather"  # 204
curl -sI -X PUT "$BASE/weather" | tr -d '\r' | grep -i '^allow:'                      # allow: GET, HEAD
# the exemptions
curl -s -X POST "$BASE/mcp" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | head -c 60                    # a tools list
curl -s -o /dev/null -w "%{http_code} POST /es/mcp\n" -X POST "$BASE/es/mcp"          # 404
# our own session, named so /api/mcp-usage lists it under "our own sessions"
curl -s -X POST "$BASE/mcp" -H 'content-type: application/json' -H "user-agent: $UA" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"crosbynews-verify","version":"1"}}}' | head -c 60
```

A 405 is still a normal response here: it carries the security headers like
everything else, so check one if section 2 is in doubt.

When everything passes, say so plainly. Otherwise list only the failures with the
observed value next to the expected one.
