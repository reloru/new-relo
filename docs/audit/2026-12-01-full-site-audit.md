# Full site audit — 2026-12-01

A fresh, read-only audit of crosbynews.com and this repository, the day after
the 2026-11-30 audit (`2026-11-30-full-site-audit.md`) and its fixes
(`2026-12-01-full-site-audit-fixes.md`). It re-checks each of those 31 fixes
live, looks for regressions they introduced, and audits the site again from
scratch: the live Worker in both languages, every endpoint, the MCP server,
the feeds against their upstreams, KV and D1, browser rendering on phone and
desktop, accessibility, search signals, the Cloudflare zone, CI, the docs, and
a code review weighted toward the code the fixes touched.

Started Tuesday 2026-12-01 08:12 UTC (02:12 CST), finished about 08:50 UTC.
Branch `claude-code/exciting-heisenberg-veo3oy`, from `main` at `d6bf60d`
(#339). The Worker version live throughout was `83c134a5`, deployed
2026-12-01 04:52 UTC by #339's merge.

## Rules of engagement

The owner asked for an audit with no changes to the website; fixes happen in a
later session working from this file. So:

- Nothing was changed: no code, no deploy, no canary route, no KV or D1
  write, no zone setting, no GitHub issue, comment or PR. This file is the
  only addition, committed to the session branch and not merged, because a
  push to `main` redeploys the Worker.
- Every request to crosbynews.com sent the bot User-Agent from `CLAUDE.md`
  (`CrosbyNewsVerifyBot/1.0`), so the D1 page counts and the MCP usage
  counters file the audit as automated traffic. The MCP usage counter
  records a client name only from `initialize` or a modern request's
  `_meta` (`src/mcp/metrics.js:364-366`): the audit's one `initialize`
  (08:18) and its `server/discover` calls (about 08:41) named
  `crosbynews-verify`; its other 23 MCP requests (`tools/list`, 20
  `tools/call`, two broken bodies) carry no name by protocol. No browser
  User-Agent was used, so the browser-versus-bot
  byte comparison was not repeated (see "Not checked"). Upstream sources
  (NWS, NWPS, NHC, AirNow, HHD, the Forest Service, TranStar, Crosby ISD,
  USGS, EPA) were fetched from the container with a generic User-Agent.
- D1 was read with `SELECT` only (and `migrations list`); KV with `list` and
  `get --remote`; the Cloudflare API and GraphQL analytics with reads only;
  GitHub with `GET` only.
- No `POST` was sent to `/api/push/*` or `/api/news/*`.
- The repository is public, so a security finding names the location, the
  consequence and the fix, not a working exploit.

## Summary

**No high-severity finding. Every one of the 31 fixes from yesterday holds
live, with two partial exceptions: UI-3's `lang="en"` marking never reached
the traffic page (UI-8 below), and CI-4's schedule move did not make Pollen
watch timely (CI-6).** The site is otherwise healthy and truthful: all 37
local checks pass, all 60 pages and 39 other routes answer correctly, every
feed matches its upstream, the D1 record is consistent, every `/api/*` body
validates against `/openapi.json`, the Nu checker reports nothing on all 60
pages, and axe 4.14 reports no violation on any page in light or dark mode
or with the phone menu open. No console error, CSP violation, third-party
request, cookie, or sideways scroll at 320, 390 or 1280 px.

12 new findings: 2 medium, 10 low.

1. **DATA-5 (Medium).** The calendar's "upcoming" list drops today's
   all-day school entries at noon Central and keeps yesterday's evening
   events overnight, on `/calendar`, `/api/calendar`, the home page and the
   MCP tool. Today (Dec 1) "End of Grading Period" and the STAAR test leave
   those lists at 12:00 PM CST.
2. **UI-8 (Medium).** TranStar's English on `/es/traffic` is not marked
   `lang="en"` (WCAG 3.1.2); NHC watch-area names on `/es/tropics` will have
   the same gap, and a few English NWS product names on `/es/alerts` and
   `/es/burn-ban` arguably do.

### Index

| ID | Sev. | Finding | PR batch |
|---|---|---|---|
| DATA-5 | Medium | Calendar "upcoming" drops today's all-day entries at noon, keeps yesterday's overnight | 1 |
| UI-8 | Medium | TranStar English on `/es/traffic` (and NHC area names on `/es/tropics`) not marked `lang="en"` | 1 |
| API-5 | Low | `/hourly`, `/api/weather` `hourly` and MCP `get_forecast` start at an ended hour | 1 |
| SEC-5 | Low | Subscribe shares the MCP rate limit (600 a minute per IP); push store and dispatch still unbounded | 1 |
| DATA-6 | Low | School calendar refreshed once a day; 18 new entries in the next ten days missing, one moved event on its old date | 1 |
| API-4 | Low | RSS ETags still from the feed's stamp; OpenAPI still says every ETag is | 1 |
| UI-9 | Low | Home "Feels like" row repeats the high | 1 |
| UI-10 | Low | Older-datum crest table numbers rows by date under a "#" that reads as a rank | 1 |
| LIVE-5 | Low | Browser 404 varies on `Accept` without `Vary: Accept` | 1 |
| LIVE-4 | Low | `Last-Modified` sent, `If-Modified-Since` never answered | 1 |
| DATA-4 | Low | Two news headlines carry the outlet's name or a section label | 2 |
| CI-6 | Low | Pollen watch's first run on the new schedule was 14 hours late | 2 |

## The 31 fixes of 2026-11-30, re-checked

| ID | Live evidence today | Holds |
|---|---|---|
| DATA-1 | `/tropics` and `/es/tropics` (HTML, Markdown) and MCP `get_tropical_outlook` print "published Nov 30, 2026, 5:09 PM CT" and the Dec 1 – May 14 sentence; `outlookIssued` `2026-11-30T23:09:57Z` equals NHC's `TWOAT.xml`; tropics attempted about hourly | Yes |
| SEC-3 | Deploy job of run 46578796387 (04:52 UTC): `npm ci`, then "Using Wrangler 4.169.0" twice, no `npm i wrangler@4`; `check-ci-pins` passes | Yes |
| SEC-1 | No `nel`, `report-to` or `speculation-rules` header on any of the 60 pages or 39 other routes; zone `nel` `{"enabled": false}` | Yes |
| UI-2 | Live CSS: text `opacity` only on the navy nav links (0.85, 0.92), the menu glyph, a disabled button and the admin-only blocked row; one `rgba()` text colour (menu labels, 0.65); white clears 4.54:1 or more at every gradient stop; `test-contrast` passes | Yes |
| UI-3 | Elements carrying `lang="en"` (one of them the language link on every page): 16 on `/es/weather`, 14 on `/es/news`, 18 on `/es/mcp`, 61 on `/es/calendar`, 7 and 4 on the two gauge pages with NOAA impact statements | Where applied; gap in UI-8 |
| UI-4 | axe `scrollable-region-focusable`: 0; no box scrolls at 320 px without focus on any page | Yes |
| UI-1 | Desktop nav gaps 16 px on every pair, all 60 pages, 1280 px | Yes |
| SEO-2 | `/calendar` JSON-LD: 7 Events, all timed with the feed's venue; the Cleveland game at Cleveland Middle School | Yes (DATA-5 keeps past games in it) |
| DATA-2 | 13 items, one per story, publisher links only, KHOU's gunfire story an incident | Yes (DATA-4 is new) |
| CI-1 | "Browser tests" job green on run 46578796387 | Yes |
| CI-2 | `.gitignore` has `.env*` | Yes |
| CI-3 | Lockfile and deploy both wrangler 4.169.0 | Yes |
| CI-4 | Pollen watch at `23 17 * * 1-5`; first run 14 h 25 min late | Moved; see CI-6 |
| CI-5 | "Report result" reads `SERVED`/`ADVERTISED` through `env:`; `servedCountDate()` passes only `YYYY-MM-DD` | Yes |
| LIVE-1 | `DELETE` and `POST` 405 on all 39 non-page routes; `OPTIONS /api/weather` 204, `OPTIONS /llms.txt` 405; `POST /mcp` 200; `POST /es/mcp` and `POST /nope` 404 | Yes |
| LIVE-2 | HTML 404 in the path's language with `noindex`; 9-byte text for non-HTML and `/api/*` | Yes (LIVE-5 is new) |
| LIVE-3 | `Expires: 2027-10-01T00:00:00.000Z`, `Policy:` line | Yes |
| SEO-1 | Longest title 70 characters | Yes |
| SEO-3 | `og:locale` and its alternate on all 60 pages | Yes |
| DATA-3 | `/rain`: "2024 (from Oct 30)" | Yes |
| DOC-2 | Zone `speed_brain` off; no `speculation-rules` header | Yes |
| API-1 | MCP `instructions` name the burn ban, flood crests and warnings | Yes |
| API-2 | `atom:link rel="self"` on both feeds; news `guid isPermaLink="false"` on Google ids | Yes |
| API-3 | Every `/api/*` route answers 304 to its own ETag; ETag is a body digest in code | Yes (API-4 for the feeds) |
| UI-5 | `scrollWidth` equals the viewport at 320 px on all 60 pages | Yes |
| UI-6 | axe: no `image-redundant-alt`, `empty-table-header`, `landmark-unique`; the Nu checker's hub-hero note is gone | Yes |
| UI-7 | All seven "Rain in the forecast" chances equal NWS's text figures (30, 100, 80, 40, 60, 80, 20) | Yes |
| SEC-2 | Zone `email_obfuscation`, `automatic_https_rewrites`, `replace_insecure_js` off | Yes (bytes not re-compared) |
| SEC-4 | Code: `fcm.googleapis.com` only, 2,048-character cap, `{endpoint, added}`, paged dispatch; zone rule covers the path; `test-push` passes | As specified; residual in SEC-5 |
| PERF-1 | D1 analytics since the fix: the today query reads 39 rows a run on average (137 runs) | Yes |
| DOC-1 | No current four-hour claim in `README.md` or `docs/pages/burnban.md` | Yes |

The fixes file's open items: the off-season tropics sentence is now live and
correct (DATA-1 above). The news routine's first run on the new script is
due at 10:58 UTC, after this audit ended (see "Not checked"). The owner's
answer on the zone changes and the Harvey-row question are owner decisions
and were not re-raised.

## Findings

Same scheme as the 2026-11-30 audit, most severe first. IDs continue its
numbering by area, so a new ID never collides with an old one.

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
  `/api/calendar`), so `end ?? start` is that day's midnight. The real
  function run at fixed clocks (script under "Re-run commands"):

  | Clock (CST) | All-day entry dated Dec 1 | Timed entry Nov 30 3:00–3:30 PM |
  |---|---|---|
  | Dec 1, 2:13 AM | shown | shown |
  | Dec 1, 9:00 AM | shown | gone |
  | Dec 1, 11:59 AM | shown | gone |
  | Dec 1, 12:01 PM | **gone** | gone |

  Live at 08:13 UTC (2:13 AM CST Dec 1), `/calendar` under "Upcoming Crosby
  ISD events" opens with "November 2026: Mon 30 3:00 PM CHS Tutorials" and
  the two 5:30 PM basketball games; the home page's "Crosby ISD calendar"
  card shows the same three Nov 30 entries; MCP `get_school_events` lists
  them first; the Event JSON-LD still carries both games. From noon today,
  "End of Grading Period", "STAAR/EOC Test- English 1" and the dress-up days
  dated Dec 1 leave `/calendar`, `/api/calendar`, the home card and the MCP
  tool while it is still Dec 1. On a no-school day or an early release
  (Dec 17), the entry leaves those lists at noon (1 PM in daylight time) on
  the day itself. "Key dates" is not affected: `keyDates()` computes today
  in Central correctly (`:199-200`).
- **Why it matters.** The list is the only place most visitors see a day's
  school events, and the cut falls mid-school-day; the stale rows the other
  way read as events still to come. Same class of mistake as the "never
  `hourly[0]`" rule, in a different feed. No test covers `upcomingEvents()`.
- **Location.** `src/features/calendar.js:144-150`; callers at
  `calendar.js:319,406,463`, `home.js:284,517`, `mcp/server.js:661,1288`.
- **Fix.** Compare in the feed's own clock: take today's Central date as
  `Date.parse(<CT date>T00:00:00Z)` as `keyDates()` does, keep an all-day
  entry while its date (or its `DTEND` minus a day, when present) is today
  or later, and keep a timed entry while its end (or start plus an hour)
  is after the Central wall-clock now encoded the same way. Pin with a
  fixed-clock test in `scripts/test-calendar-keys.mjs`: the Dec 1 all-day
  entry shown at 12:01 PM and 11:59 PM CST and gone at 12:01 AM Dec 2; the
  Nov 30 3:30 PM entry gone at 3:31 PM; one case in daylight time. Update
  `docs/pages/calendar.md` (it says only "soonest first, capped 60").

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
- **Lower confidence, same class.** A targeted grep of the saved `/es`
  pages found NWS product names written in English beside a Spanish gloss,
  unmarked: the `/es/alerts` guide headings ("Tornado Warning (Aviso de
  tornado)" and four more; `src/features/alerts.js:32` onward, rendered at
  `:150`) and "(Red Flag Warning)", "(Fire Weather Watch)" on `/es/burn-ban`
  (`src/features/burnban.js:96`). WCAG 3.1.2 exempts proper names and
  technical terms, so whether these need the mark is a judgement; marking
  them costs nothing.
- **Fix.** Wrap those fields in `inEnglish()` (`src/i18n.js:18`) on Spanish
  renders; extend `test-display` with a busy traffic fixture and a tropics
  fixture with a watch area.

### API-5 (Low): `/hourly`, `/api/weather`'s `hourly` and MCP `get_forecast` start at an hour that has already ended

- **Evidence (08:13–08:14 UTC, 2:13 AM CST).** `/hourly` and `/es/hourly`
  (HTML and Markdown) open with a "1 AM" row; `/api/weather` has `current`
  at 2:00–3:00 AM (correct) but `hourly[0]` at 1:00–2:00 AM. NWS's own
  hourly product, fetched the same minute, began at 2 AM. At 08:18 UTC,
  after the 2:15 AM tick, MCP `get_forecast {"hours": 3}` began at 2 AM, so
  the stale row lasts until a tick picks up NWS's regenerated product
  (`src/lib/derived.js:62-67` says that can be an hour or more).
- **Why it matters.** `/weather` and the home page already skip ended hours
  (`nextHours()`, `src/features/weather.js:93-97`; `home.js:128`); these
  three surfaces print `data.hourly` from index 0. A visitor or an agent
  asking for "the next 3 hours" gets one that is over. The MCP tool's
  description says "upcoming hourly periods", and the published agent skill
  says `hourly` is the "next 12 hourly periods" (`src/discovery.js:187`).
- **Location.** `src/features/hourly.js:15` and `:134`;
  `src/features/weather.js:507`; `src/mcp/server.js:1374`.
- **Fix.** Use `nextHours(data, n)` in all three (48 for `/hourly`, 12 for
  the API, `hours` for MCP), and update `docs/endpoints/api/weather.md`
  ("`data.hourly.slice(0, 12)`"). Pin in `test-display` or `test-mcp-text`
  with a fixture whose first period has ended.

### SEC-5 (Low): the subscribe rate limit is the MCP threshold, so the push store and its dispatch are still effectively unbounded

- **Evidence (zone API, GET, 08:33 UTC).** The `http_ratelimit` entrypoint
  (version 4) has one rule, `http.request.uri.path in {"/mcp"
  "/api/push/subscribe"}`, 100 requests per 10 s per IP and colo: 600
  subscribes a minute from one address, for a route a real browser calls
  once. The Free plan allows one rate-limit rule, which is why SEC-4's fix
  shared it (`docs/ops/cloudflare-zone.md`, "Rate limiting"). The Worker
  stores one key per distinct allowed endpoint (`src/router.js:436-449`)
  without checking that the push service issued it.
- **Why it matters.** `pushSevereAlerts()` (`src/push.js:106-142`, called
  from `src/cron.js:76`) does one KV `get` and one `fetch` per stored
  subscription inside the cron invocation, which Cloudflare limits to 10,000
  subrequests by default (developers.cloudflare.com/workers/platform/limits,
  "Subrequests"). Enough junk subscriptions would make the dispatch for a
  tornado or flash-flood warning stop part-way, and the real subscribers
  after that point in key order would not be woken; each also costs a KV
  write. KV holds four subscriptions today, so nothing is wrong yet; this is
  the residual risk SEC-4 meant to close.
- **Fix.** Bound it in the Worker, where the Free-plan limit does not
  apply: before storing, send the same empty VAPID wake-up the cron sends
  and store the endpoint only if the push service accepts it (which status
  each service gives an endpoint it never issued was not tested here); and
  refuse new subscriptions past a cap, with the count on `/api/health`.
  Optionally dispatch through a Queue so one invocation's subrequest limit
  never decides who is warned. Pin the check and the cap in
  `scripts/test-push.mjs`, and update `docs/ops/cloudflare-zone.md` and
  `/privacy` if what is stored changes.
- **Also seen.** The four stored subscriptions predate the fix and still
  carry the `keys` field the new code no longer writes (field names read
  with `wrangler kv key get --remote`, values not printed). Harmless; they
  drop out as the subscriptions are pruned or renewed.

### DATA-6 (Low): the school calendar refreshes once a day on a premise the feed no longer meets

- **Evidence.** The cron refreshes `calendar` when the stored copy is over
  24 h old (`src/cron.js:87-99`), because the district's calendar "changes
  rarely (a handful of new events a month, not per day)". The stored copy
  (`wrangler kv key get calendar --remote`) was written 2026-11-30 12:32 UTC
  and holds 523 events; the live feed, parsed with the site's own
  `parseIcs()` at 08:20 UTC, holds 694. For Dec 1–10 the feed has 18
  entries the stored copy does not (among them "Crosby Theater Christmas
  Play" Dec 3–4, "BES Reindeer Games" Dec 3, basketball and swim meets), and
  "ROAR Store!" moved from Dec 3 to Dec 7: `/calendar` still shows it on Thu,
  Dec 3.
- **Why it matters.** A moved or added event is wrong or missing on the site
  for up to a day, and the comment justifying the cadence is contradicted by
  the feed.
- **Fix.** Refresh every few hours (one 160 KB fetch and one KV write per
  refresh, far inside the allowances), or each tick with a content
  comparison so the KV write happens only on change. Update the comment,
  the `/kv` skill's cadence line, `docs/pages/calendar.md`, `README.md`
  ("school calendar (~24h)") and the `/api/health` guidance in
  `.claude/skills/verify-site/SKILL.md` ("`calendar` (~24h)").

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
  `conditional()` if nothing else uses it, rewrite the OpenAPI
  `NotModified` description ("The ETag is a digest of the response body"),
  and update `docs/endpoints/alerts.xml.md:12` and
  `docs/endpoints/news.xml.md:11`, which document the `data.updated` seed. Extend `test-freshness` to the two feeds.

### UI-9 (Low): the home page's "Feels like" row repeats the high

- **Evidence (`/`, 08:13 UTC).** The "Today" card reads "High 70° · Low
  43° · Feels like 70°". The explainer on the same card says feels-like "is
  shown only where it adds something".
- **Location.** `src/features/home.js:153-154` adds the row whenever the
  day's highest feels-like is at least the high (`>=`), so an equal value
  shows. Every other feels-like on the site goes through `feelsLikeF()`,
  which hides a value within 3° of the temperature
  (`src/lib/derived.js:85-89`).
- **Fix.** Show the row only when the feels-like maximum is at least 3°
  above the high (the `feelsLikeF()` rule). Pin in `test-display` with a
  fixture whose feels-like equals the high.

### UI-10 (Low): the older-datum crest table numbers rows by date under the same "#" the ranked table uses

- **Evidence (`/water/cedar-bayou-crosby`, 08:13 UTC).** "Highest recorded
  crests" numbers rows by height (#1 58.99 ft). The table below it, "Crests
  on an older gauge datum", also has a "#" column, but its rows are in date
  order: #1 is 23.29 ft (Apr 19, 2009) and the highest old-datum crest,
  28.33 ft on Oct 18, 1994, is #12.
- **Why it matters.** Directly under a ranked table, "#1" reads as "highest"
  and is not.
- **Location.** `src/features/gauge.js:137` sorts `oldCrests` by date; the
  shared crest-table renderer prints a row number (`:323` HTML, `:485`
  Markdown).
- **Fix.** Drop the "#" column from the older-datum table (or rank it by
  stage like the one above), in HTML and Markdown, both languages.

### LIVE-5 (Low): the browser 404 changes with `Accept` but sends no `Vary: Accept`

- **Evidence (08:30 UTC).** `GET /nope` answers 404 `text/html` (13,022
  bytes, the header, "Page not found", `noindex`) with `Accept: text/html`,
  and 404 `text/plain` (9 bytes) without it. Neither response carries `Vary`
  or `Cache-Control`. Every content page sends `Vary: Accept`.
- **Why it matters.** RFC 9111 §4.2.2 makes 404 heuristically cacheable, so
  a cache in between may hand the HTML page to an API client or the 9-byte
  text to a browser. Cloudflare does not cache Worker responses here, so
  nothing breaks today; it is the one Accept-negotiated response without the
  header.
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
  `Last-Modified`. Extend `test-freshness` either way.

### DATA-4 (Low): two headlines on `/news` carry their outlet's name or section label

- **Evidence (`/news`, `/api/news`, the home page and MCP
  `get_crosby_news`; snapshot 2026-11-30 14:38 UTC).** "From pews to
  pour-overs: 7 Brew Coffee plans $1.5 million Crosby location - Star-Courier
  News" (source: Star-Courier News) and "Crosby ISD residents question
  proposed $208 million bond | Local" (Baytown Sun). The outlet is already
  printed after each headline, so the first reads "Star-Courier News … —
  Star-Courier News".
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

### CI-6 (Low): Pollen watch's first run on the new schedule was 14 hours late

- **Evidence (Actions API).** CI-4 moved `pollen-watch.yml` to
  `23 17 * * 1-5`. Its only run since then started 2026-12-01 07:48 UTC, for
  Monday's 17:23 UTC slot: 14 h 25 min late (the runs before the move were
  5–10 hours late). `news-fallback.yml` (`17 9,15,21 * * *`) kept its
  pattern: two scheduled runs a day, at about 17:30–22:30 and 02:00–04:00
  UTC, so the 09:17 slot has not run once in the eight days listed.
- **Why it matters.** One sample, so not proof the move made it worse; but
  the backstop that should catch a missed weekday pollen count by early
  afternoon Central catches it the next morning, and `docs/pages/pollen.md`
  and the workflow comment reason from a noon run.
- **Fix.** If the watch's timing matters, move the comparison into the
  Worker cron, which already polls HHD hourly on weekdays and can record "HHD
  lists a newer count than KV holds" on `/api/health`; keep the workflow
  only to file the issue. Otherwise say in the comment and the doc that the
  watch runs "some time after 17:23 UTC, often the next morning".

## Proposed PR batches

`CLAUDE.md`: "One change per PR, verified live before the next. An audit's
non-critical findings share one PR, two at most." Nothing here is high
severity.

1. **Site code** (`src/`, its tests, `docs/pages/`, `docs/endpoints/`,
   `docs/ops/cloudflare-zone.md`, the `/kv` and `/verify-site` skills where
   named): DATA-5, UI-8, API-5, SEC-5, DATA-6, API-4, UI-9, UI-10, LIVE-5,
   LIVE-4. DATA-5 is what visitors meet every school day; if the fixing
   session wants it live sooner, it can ship alone first. Nothing here
   touches the three CSP-hashed scripts, so no digest changes.
2. **News routine and CI** (`scripts/fetch-news.mjs`,
   `scripts/test-fetch-news.mjs`, `.github/workflows/pollen-watch.yml` or
   the cron, `docs/pages/pollen.md`, `docs/ops/news-pipeline.md`): DATA-4,
   CI-6. If CI-6 moves the comparison into the cron, that part belongs in
   batch 1.

Any new test goes into `.github/workflows/deploy.yml` (`CLAUDE.md`,
"Tests"), and each check should be mutation-tested as `CLAUDE.md` describes.

## Checked and clean

- Local gates: syntax over `src/`, all 37 check and test scripts (the three
  browser tests included), `npm ci` (0 vulnerabilities), `wrangler deploy
  --dry-run`. Every test script is a step in a workflow.
- All 60 sitemap pages: 200, one `<h1>`, HEAD, `Vary: Accept`, ETag
  revalidation, both Markdown forms, PUT 405, self-canonical, unique titles
  (70 or fewer characters) and descriptions (50–160), `og:locale`.
- All 39 non-page routes: right status and type, 405 on other methods, 304
  on their ETags, `security.txt` fixed.
- Every feed against its upstream: NWS 7-day (14 periods identical, rain
  chances as NWS's text rounds them), hourly and alerts (none active); NWPS
  stages and thresholds for six gauges; NHC outlook and storms; AirNow;
  HHD pollen (counts and categories); the Forest Service burn ban for Harris
  and seven neighbours (all "No"; Galveston's ban, seen yesterday, has
  ended); TranStar incidents and closures (one relevant closure, correctly
  kept); USGS rain by Central day for Nov 25 – Dec 1; USGS fishing stations.
  The EPA hourly UV 404 at night is the documented gap (#306).
- KV: the 46 keys are exactly the `/kv` skill's set (28 `mcpm:` shards).
- D1: no pending migrations; row counts grew as expected (rain 73,073,
  gauge_daily 126, hits 7,801); rain readings 96 a day for Nov 28–30, 6 so
  far today; newest pollen, AQI and gauge rows match the feeds.
- D1 cost since the fixes (GraphQL, Nov 30 14:30 – Dec 1 08:30): the only
  whole-table reads are the two `/rain` rollups the earlier audit accepted.
- Every `/api/*` body validates against `/openapi.json` (3.1.0, info
  1.7.0, 11 paths), no undocumented fields.
- MCP: 17 tools, each called and matching its page; bad arguments, an
  unknown tool and a broken body give the documented errors; modern-era
  `server/discover` lists four versions; server card and registry metadata
  at 1.10.0. Only text changed in `src/mcp/` since yesterday.
- Browser (Chromium, 60 pages): no console error, CSP violation,
  third-party request or cookie; no sideways scroll at 320, 390 or 1280 px;
  nav gaps 16 px; axe 4.14 clean in light and dark at 320 px and with the
  phone menu open; axe at 1280 px on five pages clean (gradient contrast
  "incomplete", covered by `test-contrast` and the stop check above).
- The Nu HTML checker: no message of any level on the 60 pages.
- JSON-LD: 84 blocks parse; types Organization, WebSite, Event, Place,
  BreadcrumbList, WebPage, Dataset and the like; no forecast, rating or FAQ.
- Unmarked English on Spanish pages: a word-ratio scan of the 30 `/es`
  pages found nothing, but it also missed UI-8, so it has low sensitivity;
  a targeted grep of the saved Markdown for English agency words found only
  what UI-8 lists.
- The push event lists in `src/push.js` and `src/assets/sw-script.js` match
  (six events).
- Zone: NEL, Speed Brain and the three rewriters off as recorded; SSL
  strict, TLS 1.2 minimum, HSTS without preload (settled), rulesets exactly
  as `docs/ops/cloudflare-zone.md` describes.
- GitHub: all runs since the fixes green except the PR #337 run the fixes
  file already explains; 0 open code-scanning and Dependabot alerts; no
  open PRs; the backlog is nine issues, none new.

## Not checked, and why

- **The news routine's 10:58 UTC run**, the first on the new script, had
  not happened when this audit ended.
- **The browser-versus-bot byte comparison** for edge rewriting was not
  repeated, because a browser User-Agent counts as a visit; the zone
  settings that would rewrite bytes were read instead (all off).
- **Upstreams from the deployed Worker** (the `CLAUDE.md` canary recipe is a
  deploy). Upstreams were read from the container; Google News was not
  fetched.
- **Lighthouse, DNS, CAA, DMARC, DNSSEC and certificates**: checked
  yesterday, and nothing in the fixes touches them.
- **Safari/WebKit**: only Chromium is installed.
- **Web Push end to end and an active alert**: no NWS alert was active, and
  subscribing a browser would write to production KV.
- **The admin views** (`ADMIN_KEY`) and **secret-scanning alerts** (the
  session's GitHub proxy refuses that path).
- **Spanish quality** beyond the mechanical `lang="en"` scan, and the phone
  numbers on `/emergency` against the agencies' own pages (unchanged since
  the earlier audits).
- **TranStar's "IH-10 East … Bayou Dr to Cedar Ln" closures** are excluded
  by the corridor filter; where Cedar Ln meets IH-10 East was not
  established, so whether they belong on `/traffic` is open.

## Settled decisions, not re-raised

The earlier audit's list stands (HSTS preload declined, CSP
`'unsafe-inline'` fallback, data-URI touch icon, SPF `~all`, Workers Logs
off, IndexNow removed, no `Origin` check on `/mcp`, the flat layout
withdrawn), plus the fixes file's choices: tropics hourly all year, NEL off
rather than disclosed, Title Case gauge titles kept, the renewal check
non-required, no `PRAGMA optimize` migration.

## Process log

Times are UTC (Central is six hours behind).

- **08:12** Read both earlier files in full: the 2026-11-30 audit (31
  findings) and the 2026-12-01 fixes record (all 31 fixed in #335–#338, six
  zone changes, five items still open). Read `CLAUDE.md`, the seven rule
  files and the `/verify-site` skill. Created this file.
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
  Titles, descriptions, canonicals, `lang`, `og:locale` as listed above.
  `If-Modified-Since` never yields 304 (LIVE-4). TTFB through the session
  proxy: median 0.10 s, worst `/fishing` 0.38 s.
- **08:14–08:15 Non-page routes** (the 38 from `/verify-site` plus
  `/api/push/vapid-key`): see the LIVE-1 row. `/api/uv`, `/api/rain` and
  `/api/history` are 404; `ENDPOINTS` registers no such paths, so that is
  correct. No `nel`, `report-to` or `speculation-rules` header anywhere.
  Homepage headers: HSTS, CSP, COOP, XFO, nosniff, Referrer-Policy,
  Permissions-Policy, `Vary`, the `Link` set.
- **08:15** `/api/health`: cron 0.2 h ago, every feed `ok`; tropics
  attempted 1:45 AM CST.
- **08:16** The off-season tropics sentence, live (DATA-1 row).
- **08:17** News snapshot read: DATA-2 holds; DATA-4 found.
- **08:17–08:18 Weather upstream.** NWS `gridpoints/HGX/75,101` forecast
  (generated 08:13:38) and hourly, alerts by point: identical; API-5 found
  comparing the hourly first periods. MCP `get_forecast {"hours": 3}` at
  08:18 began at 2 AM.
- **08:18–08:20** NWPS for six gauges (stage, flow, category, thresholds):
  identical to the 08:00 snapshot. NHC `TWOAT.xml` (outlook 23:09:57 Nov 30,
  "the last regularly scheduled Tropical Weather Outlook of the 2026 Atlantic
  Hurricane Season") and `CurrentStorms.json` (empty): match. AirNow
  `ziplatlong`: ozone NowCast 3 "Good" at Houston North Wayside (the
  `latLong` endpoint now answers "retired as of October 1, 2026"; the
  Worker uses `ziplatlong`, which works). HHD Nov 30 page: tree 56, weed 70,
  grass 0, mold 10,515 with the same species counts. Forest Service layer:
  Harris and all seven neighbours "No". TranStar: 2 incidents (neither
  near), 122 closures, one relevant (US-90 Uvalde to Lake Houston Pkwy).
- **08:20–08:22 Calendar upstream.** Crosby ISD's feed (302 to a cached
  `.ics`, 159,565 bytes, 696 VEVENTs). DATA-5 found from the Nov 30 entries
  still listed, confirmed with the real `upcomingEvents()` at fixed clocks;
  DATA-6 found from the diff (re-measured at 08:37 against the full KV
  snapshot after a first diff against the capped `/api/calendar` overstated
  it).
- **08:22–08:24** USGS rain (15-minute series, Nov 25 – Dec 1, summed by
  Central day): equal to `/rain`. USGS `latest-continuous` for three
  fishing stations: equal. EPA UV: hourly 404, daily still Nov 30 (the
  documented night gap); `/uv` says "not available right now".
- **08:24–08:26** KV list (46 keys); push subscriptions' field names only
  (SEC-5 "Also seen"). D1: tables, `migrations list` (none pending), row
  counts, newest rows. D1 GraphQL analytics for statements since the fix.
- **08:23–08:26 Browser pass** (Playwright Chromium, bot User-Agent,
  service workers blocked): the 60 pages at 390, 320 and 1280 px, axe 4.14.1
  in light and dark at 320 px in a CSP-bypassing context (the page CSP
  blocks an injected axe, as it should), and again on the open phone menu.
  All clean.
- **08:26–08:28** Independent contrast check from the live CSS (every
  gradient stop against white, every `opacity` and `rgba()` text rule). The
  Nu checker on the 60 saved pages: no messages. JSON-LD parsed on all 60.
  `lang="en"` counts and a word-ratio scan of the 30 Spanish pages; UI-8
  found by reading `/es/traffic`.
- **08:28–08:30 MCP** (`tools/list` and all 17 tools with no arguments;
  the session's `initialize`, at 2025-06-18, was at 08:18).
  `get_school_events` confirmed DATA-5. Code diff since `b4f442d` read for
  `src/index.js`, `src/push.js`,
  `src/pages/notfound.js`, `src/cron.js`, `src/router.js`, `src/mcp/`.
- **08:30** 404s for HTML and plain clients, `/es` and nested paths:
  LIVE-5 found.
- **08:30–08:32 GitHub.** The last 40 runs, the latest deploy's jobs, the
  scheduled runs of both backstop workflows (CI-6), open PRs and issues,
  code-scanning and Dependabot alerts.
- **08:32–08:34 Zone** (settings, `http_ratelimit`, redirect and custom
  rulesets, plan): as recorded; SEC-5 from the rate-limit rule. Cloudflare's
  documentation on the subrequest limit read for SEC-5.
- **08:34–08:36** Sitemap (60 URLs, 40 `<lastmod>`) against each page's
  `Last-Modified`: the sitemap dates content changes and the header dates
  the last refresh, which differ by design. `robots.txt`, `llms.txt` and the
  agent skill read; OpenAPI validation of every `/api/*` body with Ajv 2020.
- **08:36–08:38** Docs drift: stale ETag and cadence statements (API-4,
  API-5, DATA-6 name the files). Home, weather, burn-ban, traffic, history,
  gauge and emergency pages read in full; UI-9, UI-10 found. Every test
  script confirmed as a workflow step.
- **08:38–08:45** The five fixes not yet seen live (CI-2, CI-5, DOC-1,
  SEC-3 from the deploy log, API-2 from the saved feeds), MCP error paths
  and modern-era `server/discover`, `OPTIONS` answers. Restructured this
  file.

## Re-run commands

Every live request uses the bot User-Agent:

```bash
UA='Mozilla/5.0 (compatible; CrosbyNewsVerifyBot/1.0; +https://crosbynews.com/)'
```

DATA-5, the real function at fixed clocks (save as a `.mjs` file outside
the repo and run with `node`; expect the all-day row to survive noon once
fixed):

```js
import { upcomingEvents } from "/home/user/new-relo/src/features/calendar.js";
const ev = [
  { summary: "All-day Dec 1 (no DTEND, as the feed sends)", start: Date.UTC(2026, 11, 1), allDay: true, end: null },
  { summary: "Timed Nov 30 3:00-3:30 PM", start: Date.UTC(2026, 10, 30, 15), allDay: false, end: Date.UTC(2026, 10, 30, 15, 30) },
];
for (const iso of ["2026-12-01T08:13:00Z", "2026-12-01T17:59:00Z", "2026-12-01T18:01:00Z"]) {
  const real = Date.now; Date.now = () => Date.parse(iso);
  console.log(iso, upcomingEvents(ev).map((e) => e.summary));
  Date.now = real;
}
```

DATA-6, the stored calendar against the feed:

```bash
npx wrangler kv key get calendar --namespace-id da96de7daed84b69b32778058b374d5f --remote > kv_calendar.json
curl -sL 'https://www.crosbyisd.org/cf_calendar/feed.cfm?type=ical&feedID=BB92BE3D0A3744EA9AF7870F2D07E0A2' -o isd.ics
# parse isd.ics with parseIcs() from src/features/calendar.js and diff "date summary" keys for the next ten days
```

API-5 (the first hourly period should not have ended):

```bash
curl -s -A "$UA" https://crosbynews.com/api/weather | python3 -c "import sys,json,datetime; d=json.load(sys.stdin); print(d['hourly'][0]['endTime'], datetime.datetime.now(datetime.timezone.utc).isoformat())"
```

UI-8 (expect the closure text inside `lang="en"` once fixed):

```bash
curl -s -A "$UA" -H 'Accept: text/html' https://crosbynews.com/es/traffic | grep -o '<ul class="closures">.*</ul>' | head -c 600
```

LIVE-4 and LIVE-5:

```bash
lm=$(curl -s -A "$UA" -H 'Accept: text/html' -D - -o /dev/null https://crosbynews.com/weather | tr -d '\r' | awk -F': ' 'tolower($1)=="last-modified"{print $2}')
curl -s -A "$UA" -H 'Accept: text/html' -H "If-Modified-Since: $lm" -o /dev/null -w '%{http_code}\n' https://crosbynews.com/weather   # 200 today
curl -s -A "$UA" -H 'Accept: text/html' -D - -o /dev/null https://crosbynews.com/nope | grep -i '^vary'                          # nothing today
```

SEC-5 (zone state, GET only):

```bash
curl -s -H "Authorization: Bearer $CLOUDFLARE_ZONE_API_TOKEN" \
  "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/rulesets/phases/http_ratelimit/entrypoint" | jq '.result.rules[] | {expression, ratelimit}'
```

CI-6:

```bash
gh api "repos/reloru/new-relo/actions/workflows/pollen-watch.yml/runs?per_page=10&event=schedule" --jq '.workflow_runs[] | .created_at'
```

The browser pass is the earlier audit's method: Playwright Chromium with the
bot User-Agent and service workers blocked, axe-core injected in a context
with `bypassCSP: true` (the page CSP correctly blocks it otherwise), the Nu
checker from the `vnu-jar` npm package, and Ajv 2020 with formats against
each `/api/*` 200 schema in `/openapi.json`.
