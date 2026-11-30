# Full site audit — 2026-11-30

A deep, read-only audit of crosbynews.com and this repository: the live Worker
in both languages, every endpoint, the MCP server, the feeds against their
upstreams, the KV cache and the D1 record, the browser rendering on phone and
desktop, accessibility, search signals, the Cloudflare zone, DNS and TLS, CI,
the docs, and a targeted code review.

Started Monday 2026-11-30 07:48 UTC (01:48 CST). Branch
`claude-code/elegant-turing-gysfpb`, from `main` at `b4f442d` (#333).

## Rules of engagement

The owner asked for an audit with no changes; the fixes happen in a later
session working from this file. So:

- Nothing was changed: no code, no deploy, no canary route, no KV or D1 write,
  no GitHub issue, comment or PR. This file is the only addition, committed to
  the session branch and not merged, because any push to `main` redeploys the
  Worker (`deploy.yml` has no path filter).
- Every live request sent the bot User-Agent from `CLAUDE.md`
  (`CrosbyNewsVerifyBot/1.0`), so the D1 page counts and the MCP usage counters
  file the audit as automated traffic. MCP calls also named the client
  `crosbynews-verify`, the `/verify-site` convention. The exceptions are the
  browser-User-Agent requests `CLAUDE.md` prescribes for auditing the edge,
  listed where they were made.
- Not run, because they write: `scripts/fetch-news.mjs` (except `DRY_RUN=1`),
  `dmarc.mjs`, `dns-aid.mjs`, `seed-burnban-periods.mjs`, `backfill-*.mjs`;
  `POST /api/push/*` and `POST /api/news/delete|restore`.
- D1 was read with `SELECT` only; KV with `list` and `get --remote`; the
  Cloudflare API with `GET` only.
- The repository is public, so a security finding names the location and the
  fix, not a working exploit.

## How to use this file

Each finding has an ID, a severity, the evidence as observed (command, output,
time), the code location, a suggested fix, the test that should pin it, and
the docs or rule file the fix must overwrite. "Proposed PR batches" groups them
under the repo's rule of one change per PR (non-critical findings at most two
to a PR).

Severity:

- **High**: the site publishes something false or unsafe, or a security hole.
- **Medium**: a real defect a visitor, agent or crawler meets, or a gap that
  hides one.
- **Low**: polish, drift, hygiene.

## Summary

_Filled in at the end._

## Findings

IDs are grouped by area: CI (repo, tests, workflows), LIVE (HTTP behaviour),
DATA (feeds, KV, D1), API (JSON, MCP, feeds for machines), UI (rendering,
accessibility), SEO, SEC (security, zone, DNS, TLS), PERF, DOC (docs drift),
CODE (bugs found by reading).

### CI-1 (Low): the two service-worker tests are not in CI, and `CLAUDE.md` says every test is pure Node

- **Evidence.** All 32 `scripts/check-*.mjs` and `scripts/test-*.mjs` pass
  locally (07:50 UTC). Of those, `test-sw-offline.mjs` (7.5 s) and
  `test-sw-revalidate.mjs` (3.4 s) are not steps in
  `.github/workflows/deploy.yml`; a loop over the scripts against
  `grep "node $f" deploy.yml` finds only those two. Both `require("playwright")`
  and boot `wrangler dev` (`scripts/test-sw-offline.mjs:21-40`), so they cannot
  run in the "Syntax check" job as written.
- **Why it matters.** The service worker is the storm-time offline path
  (`docs/endpoints/sw.js.md`), and the two regressions those tests pin (a
  dropped `ignoreVary`, a revert to cache-first) are silent in production. No
  gate runs them unless a session remembers to.
- **Location.** `.github/workflows/deploy.yml`; `CLAUDE.md` "Checks" table
  ("every `scripts/test-*.mjs` and `check-*.mjs` runs alone: pure Node, no
  install, no network") and "Tests" ("A new test must be added to
  `.github/workflows/deploy.yml`").
- **Fix.** Either add a third, non-required job (so branch protection is
  untouched) that installs Playwright's Chromium and runs both scripts, or
  state in `CLAUDE.md` and `docs/ops/ci-cd.md` that these two are local-only
  browser tests and when to run them (any change to `src/assets/sw-script.js`).
  Do not rename the two required jobs (`.claude/rules/ci.md`).

### CI-2 (Low): `.gitignore` lacks `.env*`

- **Evidence.** `.gitignore` is `node_modules/`, `.wrangler/`, `.dev.vars`.
- **Why it matters.** The owner's standing rule for Cloudflare repos lists
  `.env*` too. A session that writes a `.env` with a token (the environment
  holds `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_API_TOKEN`, an AirNow and a
  USGS key) could commit it to a public repo with `git add -A`.
- **Fix.** Add `.env*`.

### LIVE-1 (Low): non-page routes answer any HTTP method with 200

- **Evidence (07:55 UTC).** `DELETE` and `PATCH` return 200 with the normal
  body on `/api/health`, `/api/news`, `/llms.txt`, `/robots.txt`,
  `/openapi.json`, `/alerts.xml`, `/badge.svg`, `/manifest.json`, `/sw.js`,
  `/radar-image`, `/.well-known/security.txt`, `/.well-known/api-catalog`,
  `/api/push/vapid-key`; `PUT` and `POST /api/weather` and `PUT /sitemap.xml`
  return 200 too. Meanwhile the API's own preflight
  (`OPTIONS /api/weather`) answers `access-control-allow-methods: GET,
  OPTIONS`, content pages answer 405 with `Allow: GET, HEAD`, and
  `/mcp/server-card` and the icon files already 405.
- **Why it matters.** Nothing mutates, so nothing is at risk. It is the same
  inconsistency the 2026-08-26 audit (a.7) fixed for pages: one site, two
  answers, and a client that sends `POST` by mistake is told it worked.
- **Location.** `src/index.js:39-45` restricts only `PAGE_PATHS`; the
  non-page branches in `src/router.js:66-237` and the `/api/*` table at
  `src/router.js:832-860` never look at the method (except `/api/push/*`,
  `/api/news/*`, `/mcp`).
- **Fix.** Extend the guard in `src/index.js` to every GET-only route: a set
  of read-only paths (the `ENDPOINTS` paths, `/robots.txt`, `/manifest.json`,
  `/sw.js`, `/radar-image`, `/api/push/vapid-key`, the `.well-known` files),
  answering 405 with `Allow: GET, HEAD` (and `OPTIONS` on `/api/*`). Keep
  `POST /mcp`, `POST /api/push/subscribe|unsubscribe` and
  `POST /api/news/delete|restore` as they are. Extend `test-routes` (it
  already requests every route) to assert the 405s, and update the
  method section of `.claude/skills/verify-site/SKILL.md` and
  `.claude/rules/pages-and-routes.md` ("Pages are GET/HEAD only").

### LIVE-2 (Low): the 404 is a bare "Not found" in English, with no way back

- **Evidence.** `GET /this-path-does-not-exist` and `GET /es/nope` both
  return `404`, `text/plain`, 9 bytes: `Not found`. No navigation, no
  Spanish, no link to `/sitemap`.
- **Why it matters.** A visitor arriving from a stale link (an old share, a
  renamed page, a typo in a printed URL) meets a dead end. The site's own
  pages are all reachable from the header nav, which the 404 lacks.
- **Location.** `src/router.js:568` (the fall-through 404).
- **Fix.** Serve a small HTML 404 through the shared chrome for requests that
  accept `text/html`: the header nav, one sentence ("There is no page at this
  address."), and links to the home page and `/sitemap`, in the language of
  the path (`/es/*` gets Spanish). Keep the status 404, add
  `<meta name="robots" content="noindex">`, and keep the plain-text answer
  for non-HTML `Accept` and for `/api/*`. `test-routes` should assert both.

### LIVE-3 (Low): `security.txt` computes `Expires` at request time

- **Evidence.** `GET /.well-known/security.txt` at 07:53:57 UTC returned
  `Expires: 2027-11-30T07:53:57.681Z`: exactly one year after the request,
  to the millisecond.
- **Why it matters.** RFC 9116 §2.5.5 makes `Expires` the point after which
  the file "is considered stale and should not be used", and recommends a
  value less than a year ahead. A value that moves with every request can
  never go stale, so it no longer tells a researcher whether anyone still
  maintains the contact.
- **Location.** `src/router.js:113-127`. The comment there says this is
  deliberate ("so the file never goes stale on this self-maintaining site"),
  so this is a recommendation against a choice, not a bug.
- **Fix.** A fixed date under a year ahead, written in the source (for
  example the next 1 October), with a test that fails within 30 days of it so
  a session renews it. Optionally add `Policy:` pointing at `SECURITY.md` on
  GitHub.

### SEO-1 (Low): ten page titles run 73–114 characters

- **Evidence (sweep, 07:52 UTC).** The four gauge pages in both languages
  and `/es/burn-ban` and `/es/burn-ban/history`. Longest:
  `/es/water/east-fork-new-caney`, 114 characters, "Bifurcación Este del
  Río San Jacinto cerca de New Caney: historial de inundaciones y nivel
  actual — crosbynews.com". `/water/cedar-bayou-crosby` is 73. Every other
  title is 65 or under.
- **Why it matters.** Search results cut a title at roughly 600 px (about
  55–60 characters), so the words that distinguish these pages ("flood
  history", "nivel actual") and the site name are the parts dropped.
- **Location.** `src/features/gauge.js:282` (`${f.name}: Flood History and
  Current Level`) and `:369` (the `— crosbynews.com` suffix);
  `src/features/burnban.js:713` (`— Crosby, TX — crosbynews.com`, two
  suffixes); `src/features/burnban-history.js:77`.
- **Fix.** Lead with the distinguishing words and drop the second suffix,
  for example "Cedar Bayou flood history and level — crosbynews.com" and
  "Prohibición de quemas en el condado de Harris — crosbynews.com". The
  English gauge titles are also Title Case while every other title and the
  registry names are sentence case ("Cedar Bayou near Crosby: flood
  history"); match them. If a title test is wanted, `test-freshness` already
  renders every head and could cap titles at 70.

### SEC-1 (Medium): Cloudflare's Network Error Logging runs in visitors' browsers and `/privacy` does not say so

- **Evidence (07:51 UTC).** Every response carries
  `nel: {"report_to":"cf-nel","success_fraction":0.0,"max_age":604800}` and a
  `report-to` group whose endpoint is `https://a.nel.cloudflare.com/report/v4`.
  The Worker sets neither (`src/index.js:52-61` sets only the security
  headers); Cloudflare's edge adds them. A browser that receives them keeps
  the policy for 7 days and, for every failed request to the site (DNS, TCP,
  TLS or HTTP errors; `failure_fraction` defaults to 1.0), sends a report to
  Cloudflare with the URL, referrer, method, status and timing.
- **Why it matters.** `/privacy` says (`src/pages/privacy.js:51`, Spanish
  `:112`) that Cloudflare's request logs are "not something this site adds to
  your browser". NEL is exactly that: a reporting policy installed in the
  browser by the site's responses. Nothing in `src/`, `docs/ops/` or
  `docs/pages/` mentions NEL, so it was never a decision. `.claude/rules/privacy.md`
  ("No browser analytics script") is not broken in letter, but the page's
  claim is.
- **Fix.** Decide one of two, then make the docs match:
  1. Turn NEL off for the zone (zone setting `nel`, checked under SEC in
     the zone phase below) and confirm the header is gone live.
  2. Keep it and add one sentence to `/privacy` in both languages, with
     `test-site-metrics` updated if it pins that paragraph.
  Either way, record it in `docs/ops/cloudflare-zone.md`.

### DATA-1 (Medium): from tomorrow `/tropics` says it "checks again about every hour" and checks once a day; May 15–31 is treated as off-season

- **Evidence.** `src/cron.js:138-140` refreshes hourly only when the
  Central-time month is Jun–Nov and every 24 h otherwise. NHC's product page
  (`nhc.noaa.gov/aboutnhcprod.shtml`, read 08:00 UTC) says the Atlantic
  Tropical Weather Outlook "is issued every six hours from 15 May–30
  November". The green panel's text (`src/features/tropics.js:513`, both
  languages) is fixed: "This page checks again about every hour." Today
  (Nov 30) is the last in-season day; from Dec 1 through May 31 the sentence
  is false, and from May 15 to May 31 the site polls daily while NHC issues
  four routine outlooks a day.
- **Also.** The page never says when the outlook it describes was issued.
  `outlookIssued` is stored and served by `/api/tropics` and the MCP tool
  (`src/mcp/server.js:199`) but no renderer prints it (grep finds it only in
  `openapi.js`, `tropics.js:254/323/417` and `server.js`). After today
  NHC's last routine outlook stays at `TWOAT.xml` until May 15, so for five
  and a half months the page will state a current-sounding "not watching any
  area" from a bulletin that is weeks or months old, with no date beside it.
  Off-season Special Tropical Weather Outlooks (issued when something forms
  outside the season) could also sit unread for up to 24 h. The MCP tool's
  text has the same gap: "No active tropical systems in the Atlantic basin
  and no areas under watch for development — all clear." with no outlook
  date in the text (the date is only in `structuredContent`).
- **Fix.** Simplest and cheapest: drop the off-season throttle and refresh
  hourly all year (two small NHC requests and one KV write an hour). If the
  throttle stays, make the season `May 15 – Nov 30` in Central time and make
  the sentence say the cadence that applies. In both cases print
  "NHC outlook issued <timeTag>" under the status panel, both languages and
  Markdown. Pin with a test that renders the quiet state on Dec 1 and May 16
  (fixed clock) and checks the sentence and the cron threshold. Update
  `docs/pages/tropics.md`, `.claude/skills/kv/SKILL.md` (tropics cadence) and
  the cron header comment (`src/cron.js:8`).

### DATA-2 (Medium): `/news` lists three stories twice, files a shooting as community news, and every link is still a Google redirect

- **Evidence (`/api/news`, snapshot written 2026-11-29 10:58 UTC).** Eight
  items, about five stories:
  - ABC13 "Garage fire next to home sending heavy smoke in Crosby-area
    neighborhood" and Hoodline "Crosby-Area Garage Fire Sends Heavy Smoke
    Billowing Near Lake Shadows Drive Home", both Nov 6.
  - Wisevoter "Harris County Ends Four Bus Routes in Baytown" and Baytown Sun
    "Baytown's outskirt bus routes cut by Harris County Transit", both Nov 25.
  - KHOU "HCSO: Roadway confrontation ends in gunfire near Highway 90 in the
    Crosby area" (filed as **community**) and Click2Houston "Man dies after
    road rage shooting near Crosby…" (filed as **incident**), Nov 16–17.
  Running the routine's own `sigOf()`/`jaccard()`
  (`scripts/fetch-news.mjs:266-276`) on the pairs gives 0.29 (garage fire)
  and 0.33 (bus routes), both under the 0.35 cut at `:421`; the shooting
  pair shares no words. `gunfire` is not in `CRIME_WORDS` (`:97-105`), so
  `isCrime()` misses KHOU's headline and it sorts into the community list
  above the bond election.
- **And.** All eight `link`s are `news.google.com/rss/articles/…`
  redirects, so #294 is still live. PR #311 (resolve to publisher URLs) has
  been open and unchanged since 2026-11-17 15:15 UTC; GitHub reports its
  mergeability as unknown.
- **Why it matters.** A five-story page reads as eight, the same incident
  appears in both sections, and the rewrite outlets (Hoodline, Wisevoter)
  sit beside the originals they rewrote.
- **Fix (routine side, `scripts/fetch-news.mjs`).** Add `gunfire`,
  `gunshot`, `shots fired` to the crime words. For near-duplicates, compare
  with an overlap coefficient (shared ÷ smaller set) for items published
  within three days of each other: both pairs above score 0.5. When two
  items are one story, keep the one from the outlet that reported it first
  hand, by a short preferred-source list (KHOU, ABC13, Click2Houston,
  Houston Chronicle, Baytown Sun, Community Impact) over rewrite sites.
  Pin with these real titles in `scripts/test-fetch-news.mjs` (it already
  holds fixtures). Then land or close PR #311; it touches the same file, so
  sequence the two.

### DATA-3 (Low): `/rain` shows "2024 — 7.21 in" for a year the record covers for 63 days

- **Evidence.** The "Rain by year" row reads `2024 | 7.21 in | 26 | 63 / 366
  (1 incomplete)`. The record starts Oct 30, 2024, which the page says once,
  further down ("The record starts on Wed, Oct 30, 2024."). The "(1
  incomplete)" marker counts only the one short day, not the 303 days before
  the record began.
- **Why it matters.** Houston gets about 50 in a year; a row labelled
  "2024" with 7.21 in reads as a drought year, and this site's rule is that a
  gap is never shown as dry (`.claude/rules/data.md`).
- **Location.** `src/features/rain.js:213` (`yearLabel`).
- **Fix.** Label a year the record does not fully cover by its span:
  "2024 (from Oct 30)" / "2024 (desde el 30 de oct.)", in HTML and Markdown,
  and the same for a partial first month. Pin in `scripts/test-rain.mjs`
  with a literal expected label.

### API-1 (Low): the MCP `instructions` leave out three of the seventeen tools' subjects

- **Evidence (08:08 UTC).** `initialize` returns `instructions` (441
  characters) listing weather, air quality, pollen, the tropical outlook,
  river levels, fishing waters, roads, radar, rain, news, the school calendar
  and emergency contacts. It does not mention the burn ban
  (`get_burn_ban`), the gauges' flood history (`get_flood_history`) or the
  NWS warning history (`get_warning_history`). `server.json`'s description
  does name burn bans and floods.
- **Why it matters.** Clients show or feed `instructions` to the model as the
  server's summary; a model deciding whether this server can answer "has
  Crosby flooded before?" or "is there a burn ban?" reads this first.
- **Location.** `MCP_INSTRUCTIONS` in `src/mcp/server.js` (used at `:1423`
  and `:1542`).
- **Fix.** Add "the Harris County burn-ban status, each nearby gauge's
  recorded flood crests and river flood warnings, and the NWS warnings that
  have covered Crosby since 2005". This is not a tool-set change, so no
  version bump is required by `.claude/rules/mcp.md`; if
  `scripts/test-mcp-server.mjs` checks the surfaces that name tools, make it
  check this string too.

### API-2 (Low): the RSS feeds have no `atom:link rel="self"`, and news items use the Google redirect as their `guid`

- **Evidence.** `/alerts.xml` and `/news.xml` are well-formed RSS 2.0 with
  RFC 822 dates that parse, `ttl` 15 and 60. Neither channel has an
  `atom:link rel="self"` (the RSS Advisory Board's best-practice profile
  asks for one, and feed validators warn without it). Every `/news.xml` item
  has `<guid isPermaLink="true">https://news.google.com/rss/articles/…`.
- **Why it matters.** When #294 / PR #311 switches `link` to the
  publisher's URL, a `guid` derived from the link changes for every item, and
  feed readers show the whole feed again as new.
- **Location.** The two feed renderers: `src/features/alerts.js` and
  `src/features/news.js` (`:198-205` holds the channel).
- **Fix.** Add `xmlns:atom` and `<atom:link href="https://crosbynews.com/news.xml"
  rel="self" type="application/rss+xml"/>` (and the same for alerts). In the
  PR #311 work, keep each item's `guid` stable across the switch, for
  example the Google id kept as `gnLink` with `isPermaLink="false"`.

### CI-3 (Low): Wrangler is 13 minor versions behind

- **Evidence.** `package-lock.json` pins `wrangler` 4.156.0; `npm outdated`
  reports 4.169.1 as wanted and latest (07:51 UTC). `npm ci` reports 0
  vulnerabilities. `compatibility_date` is `2026-08-11`.
- **Fix.** `npm install -D wrangler@latest` in its own PR.
  `docs/ops/ci-cd.md` ("bumping `wrangler` raises that ceiling, so a version
  bump can never violate it") says the bump needs no boot check; raising
  `compatibility_date` is a separate decision and needs a local
  `wrangler dev` (`.claude/rules/ci.md`: only raised, never guessed).

## Proposed PR batches

_Filled in at the end._

## Checked and clean

## Not checked, and why

## Settled decisions, not re-raised

These came up and were already decided; they are not findings here.

- HSTS `preload`: declined 2026-11-09 (`docs/audit/2026-11-09-hsts-preload.md`).
- CSP `'unsafe-inline'` beside the script hashes: a deliberate fallback
  (`docs/audit/2026-11-10-external-audit.md`).
- Apple touch icon as a data URI; the 512×512 `og:image`.
- SPF `~all` rather than `-all`: left to the owner, DMARC is `p=reject`.
- Workers Logs off (`wrangler.jsonc`, owner decision 2026-10-07).
- IndexNow removed 2026-11-13 (`.claude/rules/content.md`).
- No `Origin` check on `/mcp` (`.claude/rules/mcp.md`).
- The flat "bulletin" layout withdrawn (`.claude/rules/content.md`).

## Process log

Times are UTC, with Central in brackets where it matters.

- **07:41–07:48** Orientation: `CLAUDE.md`, the seven rule files, the three
  skills, every earlier audit and investigation (headings, and the
  2026-10-11 and 2026-11-10 audits in full), `src/registry.js` (29 pages, so
  58 page URLs, and 19 endpoints), the router's non-page routes,
  `.github/workflows/deploy.yml`, and the open backlog (issues #94–#96, #275,
  #276, #281, #294, #312, #315, #334; PR #311).
- **07:48** The repository is public (`gh api repos/reloru/new-relo`), so
  security findings below carry no exploit strings.
- **07:49–07:55 Phase 1, local gates.** `node --check` over every file in
  `src/`: pass. All 32 check and test scripts, each run alone: all pass
  (timings 0.0–9.2 s; `test-mcp-metrics` 9.2 s, did not flake this run; #334
  tracks its 10-minute-bucket race). `npm ci`: 0 vulnerabilities.
  `npx wrangler deploy --dry-run`: pass, 831.94 KiB upload, 232.79 KiB
  gzipped, bindings `WEATHER`, `DB`, `ASSETS` and the two metrics switches.
  Compared the script list with `deploy.yml` (CI-1). Read `claude.yml`,
  `news-fallback.yml`, `pollen-watch.yml` (findings under CI and SEC later).
- **07:51–07:53 Phase 2, live sweep** (`tools/sweep.py`, kept in the
  re-run section). Correction to the orientation note: the registry has 30
  pages (60 URLs), not 29; the live `/sitemap.xml` lists exactly 60. For each
  URL: GET as HTML, HEAD, conditional GET on the ETag and on
  `Last-Modified`, `?format=md`, `Accept: text/markdown`, and PUT. Results:
  all 60 are 200 with exactly one `<h1>`, 15–48 KB (median 23 KB),
  `Vary: Accept`, an ETag that revalidates to 304, HEAD 200, both Markdown
  forms `text/markdown`, PUT 405, and a self-referencing canonical. The only
  pages without an ETag are `/mcp` and `/es/mcp` (custom handler; noted, not
  a finding). `PUT /es/mcp` is 404 by design. TTFB from the container
  (through the session proxy, so only relative): median 0.10 s, worst `/`
  at 0.60 s on the first request. Brotli, gzip and zstd are all served
  (`/calendar` 47 KB becomes 9.6 KB in Brotli). `alt-svc: h3=":443"` is
  advertised, which settles the HTTP/3 question the 2026-11-10 triage left
  open.
- **07:53–07:56** Search signals from the sweep: every page has `en-US`,
  `es-MX` and `x-default` alternates, all reciprocal, matching the sitemap
  (60 URLs, 180 `xhtml:link`, 40 `<lastmod>`); `<html lang>` is `en` or
  `es-MX`; all 60 descriptions are 50–160 characters and unique; titles are
  unique, but ten run 73–114 characters (SEO-1).
- **07:53–07:57** The 38 non-page routes from `/verify-site`: all 200 with
  the right content type. `security.txt` (LIVE-3). Robots and manifest read
  fine. The served SKILL.md hashes to the digest published in
  `/.well-known/agent-skills/index.json`
  (`ba1c47de…0375b1`). `/api/health`: cron 0.1 h ago, every feed `ok`;
  pollen last changed Wed Nov 25 09:30 CST and burnban Mon Nov 23 09:00 CST,
  both checked against upstream in phase 3. Homepage headers carry HSTS,
  XFO, CSP, COOP, nosniff, Referrer-Policy, Permissions-Policy and the
  `Link` set; also Cloudflare's `nel`/`report-to` (SEC-1) and Speed Brain's
  `speculation-rules`. `x-cache: hit` is the Worker's own KV marker
  (`src/router.js:603`), not a proxy cache: `/api/health` sampled three
  times returned three fresh `checkedAt` values.
- **07:55** Redirects: `http://` apex, `https://www`, `http://www` (query
  kept) and trailing slashes are one 301 each; `/WEATHER`, `//weather`,
  `/index.html`, `/es/api/weather`, `/es/sitemap.xml` are 404. Method
  guards: `DELETE /es` 405, `POST /nope` 404, `POST /es/mcp` 404, but see
  LIVE-1. CORS on `/api/*`: `*`, preflight 204. The 404 body (LIVE-2).
- **07:57–08:06 Phase 3, every feed against its upstream**, fetched from the
  container with a generic User-Agent and the session's AirNow and USGS keys,
  each read with a pattern looser than the site's parser:
  - weather: NWS `gridpoints/HGX/75,101` hourly and 7-day, alerts by point
    (none active). Identical: 51 °F mostly cloudy for the 1–2 AM CST hour,
    "Overnight 43 / Monday 61 / Monday Night 45 / Tuesday 70".
  - UV: EPA's hourly product answered 404 for ZIP 77532, ZIP 77002 and
    Houston by city at 07:58 UTC, and its daily product still showed Nov 29.
    This is the documented nightly gap (`src/features/air.js:80-89`, #306),
    so `/uv` saying "not available right now" and `/api/health` `uv ok` are
    both by design.
  - water: all six gauges' stage and flood thresholds equal NWPS's; the
    `noFlow` suppression from the 2026-10-11 audit holds for SHLT2 and
    HSJT2.
  - tropics: no Atlantic storms, nothing watched; the outlook's own
    `pubDate` (05:05:44 UTC) is the one stored, not the channel's. DATA-1.
  - air: AirNow `ziplatlong`: ozone NowCast 12 "Good" at Houston North
    Wayside, 01:00 CST, exactly as served.
  - pollen: HHD's index lists Nov 25, 23, 20, 19, 18 (no Nov 24, none over
    Thanksgiving); the site serves Nov 25 with the right `officialUrl`.
  - burn ban: the Forest Service layer (all 254 counties, filtered locally)
    has Harris "No"; of the seven neighbours only Galveston "Yes"; the page
    and the history row (Sep 17 – Nov 16, 2026, with the Fire Marshal's
    announcement) agree.
  - traffic: TranStar's `incidents_rss.xml` (4 items) and
    `laneclosures_rss.xml` (93): a loose match finds only US-90 Alternate and
    an inner-loop IH-10 closure, both correctly excluded; 0 and 0 is right.
  - calendar: Crosby ISD's iCal (525 events through Nov 2027) against the
    served 60 (Nov 30 – Dec 9): nothing extra, nothing missing in that window;
    winter break Dec 18 – Jan 4 matches (students return Jan 5).
  - rain: USGS 15-minute amounts for 08072000 summed by Central day equal the
    page to the hundredth for Nov 23–30 (7-day total 0.05 in).
  - fishing: USGS `latest-continuous` for four stations matches (later
    readings differ only by the hour posted after the 07:45 tick).
  - news: DATA-2.
- **08:03–08:07 The record (D1, `SELECT` only).** Seven migrations applied
  (0001–0007, Nov 11–17). Rows: nws_events 1,710; alerts 4; gauge_crests
  134; gauge_meta 6; gauge_daily 120 (20 days × 6 gauges); pollen_daily 10;
  aqi_daily 20; burnban_periods 13; gauge_peaks 139; rain_readings 72,977;
  water_samples 2,341; hits 7,365. Rain on the daylight-saving days: 100
  readings on 2024-11-03, 2025-11-02 and 2026-11-01, 92 on 2025-03-09 and
  2026-03-08, exactly what `expectedReadings()` expects; no duplicate
  readings; the only short days are the first (2024-10-30), two sensor gaps
  (2025-07-14, 2026-05-27) and today. Pollen rows skip Nov 11 and Nov 24,
  days HHD published nothing. Alerts were filed within about two minutes of
  NWS sending them. `hits` holds only closed-set labels (no raw paths, user
  agents or referrers), 28,669 of its counted requests are 404s.
- **08:05** KV (`list --remote`): 43 keys, exactly the set the `/kv` skill
  documents (the nine content keys, `cron_status`, `news_blocklist`,
  `mcp_metrics`, `river_products`, the orphaned `indexnow_state`, four
  `push:` subscriptions, no `push_notified`), plus 25 `mcpm:` shards, all in
  the two newest 10-minute buckets, so the fold is keeping up.
- **08:07–08:12 Phase 4, contracts.**
  - Every `/api/*` body saved at 07:53 validates against its 200 schema in
    the live `/openapi.json` (OpenAPI 3.1.0, info version 1.7.0, 11 paths),
    with Ajv 2020 and formats; no undocumented top-level fields.
  - MCP (about 30 calls, bot User-Agent, client `crosbynews-verify`):
    `initialize` at 2025-06-18 echoes that version, `serverInfo` 1.10.0
    (equal to `server.json` and to the registry's latest, published
    2026-11-18). `tools/list`: 17 tools, each with a title and
    `readOnlyHint`, 16 with an `outputSchema` (not `get_radar`, which returns
    an image). Each tool called once with no arguments: all succeed, and their
    text matches what the pages say. Bad arguments (`hours: "abc"`,
    `hours: 1000`, `limit: -5`, an unknown `zone`) return actionable
    `isError` text, an unknown tool `-32602`, a broken body 400 `-32700`, a
    batch two results, `GET` with `Accept: text/event-stream` 405 with
    `Allow: POST, OPTIONS`. Modern era: `server/discover` with the 2026-07-28
    headers lists four versions; a mismatched `Mcp-Method` gets 400
    `-32020`. The legacy `initialize` response header reads
    `mcp-protocol-version: 2025-11-25` while the body negotiates 2025-06-18,
    which `.claude/rules/mcp.md` documents. API-1.
  - `/.well-known/mcp/server-card.json` lists the same 17 tools and 1.10.0;
    `/mcp/server-card` (SEP-2127) and `/.well-known/ai-catalog.json` point at
    each other correctly; `/.well-known/api-catalog` has the 10 data
    endpoints, each with `service-desc`, `service-doc` and `status`.
  - RSS: API-2. The MCP tropical text says "no areas under watch for
    development — all clear" with no outlook date (added to DATA-1).

## Re-run commands

_Collected at the end._
