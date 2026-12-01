# Full site audit — 2026-12-01

A fresh, read-only audit of crosbynews.com and this repository, the day after
the 2026-11-30 audit (`2026-11-30-full-site-audit.md`) and its fixes
(`2026-12-01-full-site-audit-fixes.md`). It re-checks each of those 31 fixes
live, looks for regressions they introduced, and audits the site again from
scratch: the live Worker in both languages, every endpoint, the MCP server,
the feeds against their upstreams, KV and D1, browser rendering on phone and
desktop, accessibility, search signals, the Cloudflare zone, CI, the docs, and
a code review weighted toward the code the fixes touched.

Started Tuesday 2026-12-01 08:12 UTC (02:12 CST). Branch
`claude-code/exciting-heisenberg-veo3oy`, from `main` at `d6bf60d` (#339).

## Rules of engagement

The owner asked for an audit with no changes to the website; fixes happen in a
later session working from this file. So:

- Nothing is changed: no code, no deploy, no canary route, no KV or D1 write,
  no zone setting, no GitHub issue, comment or PR. This file is the only
  addition, committed to the session branch and not merged (a push to `main`
  redeploys the Worker).
- Every live request sends the bot User-Agent from `CLAUDE.md`
  (`CrosbyNewsVerifyBot/1.0`); MCP calls name the client `crosbynews-verify`.
  Exceptions are listed in the process log with times.
- D1 is read with `SELECT` only; KV with `list` and `get --remote`; the
  Cloudflare API with `GET` only.
- The repository is public, so a security finding names the location and the
  fix, not a working exploit.

## Status

In progress. Findings are added as they are confirmed; the summary is written
last.

## Findings

Same scheme as the 2026-11-30 audit. IDs continue its numbering by area, so
a new ID never collides with an old one: CI, LIVE, DATA, API, UI, SEO, SEC,
PERF, DOC, CODE.

Severity:

- **High**: the site publishes something false or unsafe, or a security hole.
- **Medium**: a real defect a visitor, agent or crawler meets, or a gap that
  hides one.
- **Low**: polish, drift, hygiene.

### DATA-5 (Medium): the calendar's "upcoming" list drops today's all-day events at noon and keeps yesterday's evening events overnight

- **Evidence.** `upcomingEvents()` (`src/features/calendar.js:144-150`)
  keeps an event while `(e.end ?? e.start) >= Date.now() - 18 h`. The feed's
  times are floating Central wall-clock values stored as if they were UTC
  (`parseIcsDate()`, `:96-103`), so the comparison is off by the Central
  offset, and every all-day entry in Crosby ISD's feed has no `DTEND` (238 of
  238 in the feed fetched at 08:20 UTC; 41 of 41 all-day items in
  `/api/calendar`), so `end ?? start` is that day's midnight. Run against the
  real function at fixed clocks (script in the process log):

  | Clock (CST) | All-day entry dated Dec 1 | Timed entry Nov 30 3:00–3:30 PM |
  |---|---|---|
  | Dec 1, 2:13 AM | shown | shown |
  | Dec 1, 11:59 AM | shown | gone |
  | Dec 1, 12:01 PM | **gone** | gone |

  Live at 08:13 UTC (2:13 AM CST Dec 1), `/calendar` under "Upcoming Crosby
  ISD events" opens with "November 2026: Mon 30 3:00 PM CHS Tutorials" and
  the two 5:30 PM basketball games, and the Event JSON-LD still lists both
  games. From noon today, "End of Grading Period", "STAAR/EOC Test- English
  1" and the dress-up days dated Dec 1 disappear from `/calendar`,
  `/api/calendar`, the home page's calendar card and the MCP
  `get_school_events` tool while it is still Dec 1. On a no-school day or an
  early release (Dec 17), the entry leaves those lists at noon (1 PM in
  daylight time) on the day itself. "Key dates" is not affected: `keyDates()`
  computes today in Central correctly (`:199-200`).
- **Why it matters.** The list is the only place most visitors see a
  day's school events, and the cut falls mid-school-day; the stale rows the
  other way read as events still to come. Same mistake as the
  "never `hourly[0]`" rule, in a different feed.
- **Location.** `src/features/calendar.js:144-150`; callers at
  `calendar.js:319,406,463`, `home.js:284,517`, `mcp/server.js:661,1288`.
- **Fix.** Compare in the feed's own clock: take today's Central date as
  `Date.parse(<CT date>T00:00:00Z)` as `keyDates()` does, keep an all-day
  entry while its date (or its `DTEND` minus a day, when present) is today
  or later, and keep a timed entry while its end (or start plus an hour)
  is after the Central wall-clock now encoded the same way. Pin with a
  fixed-clock test in `scripts/test-calendar-keys.mjs`: the Dec 1 all-day
  entry shown at 12:01 PM and 11:59 PM CST and gone at 12:01 AM Dec 2; the
  Nov 30 3:30 PM entry gone at 3:31 PM; one case in daylight time.

### DATA-6 (Low): the school calendar refreshes once a day on a premise the feed no longer meets

- **Evidence.** The cron refreshes `calendar` when the stored copy is over
  24 h old (`src/cron.js:87-99`), because the district's calendar "changes
  rarely (a handful of new events a month, not per day)". The stored copy is
  from 2026-11-30 12:32 UTC. The feed held 525 events when the 2026-11-30
  audit read it at about 08:00 UTC and 696 at 08:20 UTC today. For Nov 30 –
  Dec 10, the live feed has 23 entries the site does not (among them
  "Crosby Theater Christmas Play" Dec 3–4, basketball and swim meets), and
  "ROAR Store!" moved from Dec 3 to Dec 7: `/calendar` still shows it on
  Thu, Dec 3.
- **Why it matters.** A moved or added event is wrong or missing on the site
  for up to a day, and the comment justifying the cadence is contradicted by
  the feed.
- **Fix.** Refresh every few hours (one 160 KB fetch and one KV write per
  refresh, far inside the allowances), or each tick with a content
  comparison so the KV write happens only on change. Update the comment, the
  `/kv` skill's cadence line, `docs/pages/calendar.md` and the
  `/api/health` guidance in `.claude/skills/verify-site/SKILL.md`
  ("`calendar` (~24h)").

### API-5 (Low): `/hourly`, `/api/weather`'s `hourly` and MCP `get_forecast` start at an hour that has already ended

- **Evidence (08:13–08:14 UTC, 2:13 AM CST).** `/hourly` and `/es/hourly`
  (HTML and Markdown) open with a "1 AM" row; `/api/weather` has `current`
  at 2:00–3:00 AM (correct) but `hourly[0]` at 1:00–2:00 AM. NWS's own
  hourly product, fetched at the same minute, began at 2 AM. At 08:18 UTC,
  after the 2:15 AM tick, MCP `get_forecast {"hours": 3}` began at 2 AM, so
  the stale row lasts until a tick picks up NWS's regenerated product
  (`src/lib/derived.js:62-67` says that can be an hour or more).
- **Why it matters.** `/weather` and the home page already skip ended hours
  (`nextHours()`, `src/features/weather.js:93-97`; `home.js:128`); these
  three surfaces print `data.hourly` from index 0. A visitor or an agent
  asking for "the next 3 hours" gets one that is over. The OpenAPI and MCP
  descriptions say "upcoming hourly periods".
- **Location.** `src/features/hourly.js:15` and `:134`;
  `src/features/weather.js:507`; `src/mcp/server.js:1374`.
- **Fix.** Use `nextHours(data, n)` in all three (48 for `/hourly`, 12 for
  the API, `hours` for MCP), and update `docs/endpoints/api/weather.md`
  ("`data.hourly.slice(0, 12)`"). Pin in `test-display` or `test-mcp-text`
  with a fixture whose first period has ended.

### UI-8 (Medium): TranStar's English on `/es/traffic` is not marked `lang="en"`

- **Evidence (08:13 UTC).** `/es/traffic` lists the scheduled closure as
  `<strong>US-90 Westbound from Uvalde to S Lake Houston Pkwy</strong>` and
  `<span class="cl-meta">Closed daily from 9:00 AM to 3:00 PM, Monday,
  November 30 to Friday, December 4 · Carriles afectados: 1 Inside
  Lane(s)</span>`. The only `lang="en"` on the page is the language link. The
  page itself says the details stay in English as TranStar publishes them.
- **Why it matters.** WCAG 2.2 SC 3.1.2 (Language of Parts, AA), the
  finding UI-3 fixed everywhere else; `.claude/rules/content.md` says this
  English is marked. Yesterday's audit saw no closures, so UI-3's evidence
  never included this page and `test-display` does not cover it.
- **Location.** `src/features/traffic.js:300` (closures) and `:285-287`
  (incidents: `i.location`, `i.lanes`), which print TranStar's text the
  same way. The same gap waits on `/es/tropics`: an NHC watch area's name
  (`d.area`, `src/features/tropics.js:573`, for example "Western Caribbean
  Sea") prints unmarked; no area is watched today, so it was not seen live.
- **Fix.** Wrap those fields in `inEnglish()` (`src/i18n.js:18`) on Spanish
  renders; extend `test-display` with a busy traffic fixture and a tropics
  fixture with a watch area.

### SEC-5 (Low): the subscribe rate limit is the MCP threshold, so the push store is still effectively unbounded

- **Evidence (zone API, GET, 08:33 UTC).** The `http_ratelimit` entrypoint
  (version 4) has one rule, `http.request.uri.path in {"/mcp"
  "/api/push/subscribe"}`, 100 requests per 10 s per IP and colo. That is
  600 subscribes a minute from one address, for a route a real browser calls
  once. The Free plan allows one rate-limit rule, which is why SEC-4's fix
  shared it (`docs/ops/cloudflare-zone.md`, "Rate limiting"). The Worker
  accepts any syntactically valid `https://fcm.googleapis.com/…` (or other
  allowed host) endpoint up to 2,048 characters and stores one key per
  distinct endpoint (`src/router.js:436-449`); nothing checks that the
  push service knows it.
- **Why it matters.** `pushSevereAlerts()` (`src/push.js:106-142`, called
  from `src/cron.js:76`) does one
  KV `get` and one `fetch` per stored subscription inside the cron
  invocation, which Cloudflare limits to 10,000 subrequests by default
  (developers.cloudflare.com/workers/platform/limits, "Subrequests"). A few
  thousand junk subscriptions, written in minutes under this limit, would
  make the dispatch for a tornado or flash-flood warning throw part-way
  through, and the real subscribers after that point in key order would not
  be woken. Each junk key also costs a KV write against the 1 M a month
  included. KV holds four subscriptions today, so nothing is wrong yet; this
  is the residual risk SEC-4 meant to close.
- **Fix.** Bound it in the Worker, where the Free-plan limit does not
  apply: before storing, send the same empty VAPID wake-up the cron sends
  and store the endpoint only if the push service accepts it (the cron
  already treats 404 and 410 as a dead subscription; which status each push
  service gives an endpoint it never issued was not tested here, since that
  would mean sending to one); and refuse new subscriptions past a cap (for
  example 5,000) with the count shown on `/api/health`. Optionally dispatch
  through a Queue so one invocation's subrequest limit never decides who is
  warned. Pin the verification and the cap in `scripts/test-push.mjs`.
- **Also seen.** The four stored subscriptions predate the fix and still
  carry the `keys` field the new code no longer writes (field names read
  with `wrangler kv key get --remote`, values not printed). Harmless;
  they drop out as the subscriptions are pruned or renewed.

### CI-6 (Low): Pollen watch's first run on the new schedule was 14 hours late

- **Evidence (Actions API).** CI-4 moved `pollen-watch.yml` to
  `23 17 * * 1-5`. Its only run since then started 2026-12-01 07:48 UTC, for
  Monday's 17:23 UTC slot: 14 h 25 min late (the runs before the move were
  5–10 hours late). `news-fallback.yml` (`17 9,15,21 * * *`) kept its
  pattern: two scheduled runs a day, at about 17:30–22:30 and 02:00–04:00
  UTC, so the 09:17 slot has not run once in the last eight days.
- **Why it matters.** One sample, so not proof the move made it worse; but
  the backstop that should catch a missed weekday pollen count by early
  afternoon Central catches it the next morning, and `docs/pages/pollen.md`
  and the workflow comment reason from a noon run.
- **Fix.** If the watch's timing matters, move the comparison into the
  Worker cron, which already polls HHD hourly on weekdays and can record "HHD
  lists a newer count than KV holds" on `/api/health`; keep the workflow
  only to file the issue. Otherwise say in the comment and the doc that the
  watch runs "some time after 17:23 UTC, often the next morning".

### LIVE-5 (Low): the browser 404 changes with `Accept` but sends no `Vary: Accept`

- **Evidence (08:30 UTC).** `GET /nope` answers 404 `text/html` (13,022
  bytes, the header, "Page not found", `noindex`) with `Accept: text/html`,
  and 404 `text/plain` (9 bytes) without it. Neither response carries `Vary`
  or `Cache-Control`. Every content page sends `Vary: Accept`.
- **Why it matters.** RFC 9111 §4.2.2 makes 404 heuristically cacheable, so
  a cache in between may hand the HTML page to an API client or the
  9-byte text to a browser. Cloudflare does not cache Worker responses here,
  so nothing breaks today; it is the one Accept-negotiated response without
  the header.
- **Location.** `src/router.js:563-565`.
- **Fix.** Send `vary: Accept` on both 404 forms (and `cache-control:
  no-store` or a short `max-age`), and assert it in `test-routes`.

### LIVE-4 (Low): pages send `Last-Modified` but never answer `If-Modified-Since`

- **Evidence (08:13 UTC).** The 42 pages that send `Last-Modified` (the
  ones backed by a feed) answer a request carrying only
  `If-Modified-Since: <that same value>` with 200 and the full body, every
  one. `If-None-Match` with the ETag gives 304 on all 60.
- **Why it matters.** A client that revalidates by date alone (some feed
  readers, older crawlers, `curl -z`) always downloads the page again.
  RFC 9110 §13.1.3 lets an origin ignore the header, so this is not a
  protocol violation, but the header the site sends invites a date-based
  revalidation it then refuses. Browsers send both headers, and the ETag
  wins, so visitors are unaffected.
- **Location.** `src/router.js:773-781` (pages) and `:868-873` (`/api/*`)
  set `last-modified` and evaluate only `if-none-match`;
  `src/lib/http.js:24-26` says so deliberately for the two RSS feeds.
- **Fix.** Either evaluate `If-Modified-Since` when `If-None-Match` is
  absent (304 when the page's instant is not after it), or stop sending
  `Last-Modified` on responses. The first keeps the sitemap `<lastmod>`
  story coherent. Extend `test-freshness` either way.

### DATA-4 (Low): two headlines on `/news` carry their outlet's name or section label

- **Evidence (`/news`, `/api/news`, snapshot 2026-11-30 14:38 UTC).** "From
  pews to pour-overs: 7 Brew Coffee plans $1.5 million Crosby location -
  Star-Courier News" (source: Star-Courier News) and "Crosby ISD residents
  question proposed $208 million bond | Local" (Baytown Sun). The outlet is
  already printed after each headline, so the first reads "Star-Courier
  News … — Star-Courier News".
- **Why it matters.** Since #337 the routine resolves each item to the
  publisher's page and its headline. `scripts/fetch-news.mjs:530` strips one
  trailing ` - Source` (Google's suffix) and nothing else, so a publisher
  title that already ends in its own name, or in a section label after `|`,
  reaches the page.
- **Also on the page.** Below the Nov 4 result "Crosby ISD voters say no to
  $208 million bond" sit two pre-election stories (Oct 21 and Oct 22) about
  the proposal. They are distinct stories, so the dedupe is right to keep
  them; whether coverage of a proposal a month after it was voted down
  belongs on the page is a content call for the owner, not a defect.
- **Fix.** After choosing the headline, strip a trailing ` - <source>` or
  ` | <source>` when it equals the item's `source`, and a trailing
  ` | Local` / ` | News` section label. Pin with the two live titles in
  `scripts/test-fetch-news.mjs`.

### API-4 (Low): the RSS feeds' ETags still come from the feed's stamp, and the OpenAPI text still says every ETag does

- **Evidence.** `src/router.js:95` and `:106` serve `/alerts.xml` and
  `/news.xml` through `conditional(request, data.updated, …)`
  (`src/lib/http.js:27`), so their ETag is `W/"<updated>"`, not a digest.
  The API-3 fix moved `/api/*` to `bodyEtag()`, but `/openapi.json` still
  describes 304 as "The ETag is derived from the cache's refresh stamp, so it
  changes exactly when the payload would" (`src/api/openapi.js:419`), and
  the comment above `conditional()` still describes the old design for
  "API + feeds".
- **Why it matters.** `.claude/rules/content.md`: "ETags are a digest of the
  bytes." The feeds' bodies are a pure function of the snapshot, so a stale
  304 needs a deploy that changes the template: #336 added `atom:link` to
  both feeds, and a reader holding a `/news.xml` ETag would get 304 for the
  old bytes until the next news write (the routine writes about once a day;
  this time the hand-run fallback at 14:38 UTC, 19 minutes after the
  deploy, happened to move the stamp). The OpenAPI sentence is now false for
  the routes it documents.
- **Fix.** Serve the two feeds through `bodyEtag()` like the pages, delete
  `conditional()` if nothing else uses it, and rewrite the OpenAPI
  `NotModified` description ("The ETag is a digest of the response body").
  `test-freshness` already pins byte digests for pages; extend it to the two
  feeds.

## Process log

Times are UTC, with Central in brackets where it matters.

- **08:12** Read both earlier files in full: the 2026-11-30 audit (31
  findings) and the 2026-12-01 fixes record (all 31 fixed in #335–#338, six
  zone changes, five items still open). Read `CLAUDE.md`, the seven rule
  files and the `/verify-site` skill.
- **08:12–08:14 Local gates.** `node --check` over every file in `src/`:
  pass. `npm ci`: 0 vulnerabilities. All 37 `scripts/check-*.mjs` and
  `scripts/test-*.mjs`, each run alone with `NODE_PATH` set for Playwright:
  all exit 0 (0.0–12.1 s; `test-mcp-metrics` 9.2 s, `test-sw-offline`
  12.1 s). `npx wrangler deploy --dry-run` with wrangler 4.169.0: pass,
  841.42 KiB, 235.77 KiB gzipped, bindings `WEATHER`, `DB`, `ASSETS`,
  `MCP_METRICS`, `SITE_METRICS`.
- **08:13–08:14 Live page sweep** (60 URLs from the live `/sitemap.xml`; for
  each: GET as HTML, HEAD, `If-None-Match`, `If-Modified-Since`,
  `?format=md`, `Accept: text/markdown`, PUT). All 60 are 200 with one
  `<h1>`, 16.8–51.3 KB (median 25.3 KB), `Vary: Accept`, HEAD 200, both
  Markdown forms `text/markdown`, PUT 405 with `Allow: GET, HEAD` (the
  `/mcp` page answers `Allow: GET, HEAD, POST, OPTIONS`; `PUT /es/mcp` 404 by
  design). Every ETag revalidates to 304 (the two `/mcp` pages carry none).
  Titles unique and at most 70 characters (longest: `/es/burn-ban/history`,
  70); descriptions unique, 50–160; canonicals self-referencing; `lang` `en`
  or `es-MX`; `og:locale` with its alternate on all 60. `If-Modified-Since`
  never yields 304 on the 42 pages that send `Last-Modified` (LIVE-4). TTFB
  through the session proxy: median 0.10 s, worst `/fishing` 0.38 s.
- **08:14–08:15 Non-page routes** (the 38 from `/verify-site` plus
  `/api/push/vapid-key`): all 200 with the right type; every one answers
  `DELETE` and `POST` with 405 (LIVE-1 fixed); every route that sends an ETag
  revalidates to 304. `/api/uv`, `/api/rain` and `/api/history` are 404:
  no such endpoints exist (checked against `ENDPOINTS` later). No `nel`,
  `report-to` or `speculation-rules` header on any response (SEC-1 and DOC-2
  fixes hold). `security.txt`: fixed `Expires: 2027-10-01T00:00:00.000Z`
  and a `Policy:` line (LIVE-3 fixed). Homepage headers: HSTS, CSP, COOP,
  XFO, nosniff, Referrer-Policy, Permissions-Policy, `Vary`, the `Link` set.
- **08:15** `/api/health`: cron 0.2 h ago, every feed `ok`. Tropics
  attempted 1:45 AM CST, about hourly as DATA-1's fix intends.
- **08:16 Open item: the off-season tropics sentence** (the fixes file had
  not seen it live). `/tropics` and `/es/tropics`, HTML and Markdown, now
  print "The National Hurricane Center's latest Atlantic outlook was
  published Nov 30, 2026, 5:09 PM CT. From December 1 to May 14 … the latest
  can be weeks old." `/api/tropics` carries `outlookIssued`
  `2026-11-30T23:09:57Z`. Live and correct.
- **08:17 News** (`/api/news`, written 2026-11-30 14:38 UTC by the hand-run
  fallback; the routine's first run on the new script is due 10:58 UTC).
  13 items, all publisher links (no `news.google.com`), the garage fire once
  (ABC13), bus routes once (Baytown Sun), KHOU's gunfire story filed as an
  incident: DATA-2's fix holds. New: DATA-4.
