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
  `crosbynews-verify`, the `/verify-site` convention. Two exceptions:
  - four requests with an iPhone Safari User-Agent at 08:21–08:22 UTC
    (`/contact` three times, `/` once), the edge audit `CLAUDE.md`
    prescribes; these count as browser visits;
  - twelve requests at about 08:22 UTC testing Browser Integrity Check:
    `/api/weather`, `/weather` and `POST /mcp` (`tools/list`, no client
    name) once each with no User-Agent and with `python-requests`,
    `Go-http-client` and `node` User-Agents; these count under the
    `unknown` and `script` labels and as four unnamed MCP calls.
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

**No high-severity finding. The site is healthy and truthful in nearly
everything checked: every gate passes, all 60 pages and 38 other routes
answer correctly, every feed matches its upstream to the reading, the record
in D1 is consistent (daylight-saving days included), the HTML validates,
and no tracker, cookie, CSP violation or third-party request exists in a
real browser. Lighthouse scored 100 in all four categories on the five
pages it ran on; its accessibility checks are a subset, and axe found the
contrast and keyboard problems below (UI-2, UI-4) on other pages, so
accessibility is not clean.**

31 findings: 9 medium, 22 low. The medium ones, in the order to fix them:

1. **DATA-1** From tomorrow (Dec 1) `/tropics` says it checks "about every
   hour" while the cron checks daily, and the page never says when NHC's
   outlook was issued; May 15–31 is polled as off-season.
2. **SEC-3** The deploy job installs whatever Wrangler 4.x is newest (it
   deployed 4.169.0 on Nov 29; CI tested the locked 4.156.0) and uses
   moving Action tags, beside the deploy token.
3. **SEC-1** Cloudflare's Network Error Logging runs in visitors' browsers;
   `/privacy` says Cloudflare adds nothing to the browser.
4. **UI-2** Text faded with `opacity` falls to 3.98–4.39:1 on six status
   panels and notes; `test-contrast` cannot see opacity.
5. **UI-3** English passages on Spanish pages lack `lang="en"`.
6. **UI-4** Scrolling tables and the hourly strip are unreachable by
   keyboard on 20 pages.
7. **UI-1** The desktop nav's link gaps equal a word space (2026-08-27 b.1,
   diagnosed then, never fixed; the fix is verified here).
8. **SEO-2** The calendar's Event markup says away games happen in Crosby
   and marks deadlines and themes as events.
9. **DATA-2** `/news` shows three stories twice, files a shooting as
   community news, and still links through Google (#294; PR #311 idle since
   Nov 17).

### Index

| ID | Sev. | Finding | PR batch |
|---|---|---|---|
| DATA-1 | Medium | Tropics cadence sentence false from Dec 1; outlook date never shown; May 15–31 treated as off-season | 1 |
| SEC-3 | Medium | Floating Wrangler and Action tags in the deploy job | 2 |
| SEC-1 | Medium | NEL on by default, undisclosed on `/privacy` | owner, then 1 |
| UI-2 | Medium | `opacity` on text drops below AA; contrast test blind to it | 1 |
| UI-3 | Medium | English on `/es` pages not marked `lang="en"` | 1 |
| UI-4 | Medium | Scroll regions not keyboard-focusable (20 pages) | 1 |
| UI-1 | Medium | Desktop nav gap 4.1 px = word space | 1 |
| SEO-2 | Medium | Calendar JSON-LD: wrong locality, non-events | 1 |
| DATA-2 | Medium | News duplicates, misfiled shooting, Google links | 2 |
| CI-1 | Low | Service-worker tests not in CI; `CLAUDE.md` says all tests are pure Node | 2 |
| CI-2 | Low | `.gitignore` lacks `.env*` | 2 |
| CI-3 | Low | Wrangler 13 minor versions behind | 2 |
| CI-4 | Low | Scheduled workflows hours late; a News fallback slot dropped daily | 2 |
| CI-5 | Low | `pollen-watch.yml` interpolates a site value into `run:` | 2 |
| LIVE-1 | Low | Non-page routes answer any method with 200 | 1 |
| LIVE-2 | Low | 404 is bare English text with no way back | 1 |
| LIVE-3 | Low | `security.txt` `Expires` computed per request (deliberate) | 1 |
| SEO-1 | Low | Ten titles 73–114 characters | 1 |
| SEO-3 | Low | No `og:locale` | 1 |
| DATA-3 | Low | `/rain` "2024" row is 63 days | 1 |
| DOC-2 | Low | Speed Brain refused on every page; the zone doc says it prefetches | owner, then 1 |
| API-1 | Low | MCP `instructions` omit three tools' subjects | 1 |
| API-2 | Low | RSS lacks `atom:link rel="self"`; news `guid` will change with #294 | 1 |
| API-3 | Low | `/api/*` ETags from `updated`, not bytes | 1 |
| UI-5 | Low | `/weather`, `/developers` overflow at 320 px | 1 |
| UI-6 | Low | Small axe items (redundant alt, empty `th`, duplicate landmark labels) | 1 |
| UI-7 | Low | Rain chance 17% beside NWS's "20%" for the same period | 1 |
| SEC-2 | Low | Email Obfuscation and two rewriters on at the zone (inert today) | owner, then 1 |
| SEC-4 | Low | Push subscription store unbounded | 1 |
| PERF-1 | Low | `/rain` single-day query scans the whole table | 1 |
| DOC-1 | Low | Burn-ban "~4h" in `README.md` and `docs/pages/burnban.md` | 1 |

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
- **Zone state (about 08:23 UTC).** `GET /zones/{zone}/settings/nel` returns
  `{"enabled": true}`, `editable: true`, `modified_on`
  `0001-01-01T00:00:00Z`: Cloudflare's default, never chosen. Cloudflare's
  NEL page (developers.cloudflare.com/network-error-logging, updated
  2026-05-07) documents the self-service off switch (`PATCH
  /zones/{zone_id}/settings/nel`, or the dashboard toggle), and says reports
  carry the page URL and referrer, with the client IP geolocated to ASN,
  country and metro and then dropped.
- **Fix.** Decide one of two, then make the docs match:
  1. Turn NEL off with that setting (a production change: confirm with the
     owner first; whether the session's zone token may PATCH settings was not
     tested, since that is a write) and confirm the `nel` and `report-to`
     headers are gone live.
  2. Keep it and add one sentence to `/privacy` in both languages, with
     `test-site-metrics` updated if it pins that paragraph.
  Either way, record it in `docs/ops/cloudflare-zone.md` beside Speed Brain.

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

### UI-1 (Medium): the desktop nav still reads as one run of words (2026-08-27 b.1, never fixed)

- **Evidence (Playwright, 1280 px, about 08:16 UTC).** Gap between consecutive
  desktop nav links: 4.1 px on every pair, on `/` and `/es`. A word space in
  the same font: 4.0 px. So "Home Weather Radar Alerts Water Levels News
  School Calendar About" (and "Inicio Clima Radar Alertas Niveles de agua
  Noticias Calendario escolar Acerca de") has no visible link boundaries;
  the screenshot shows it. The 2026-08-27 audit (b.1) found the cause
  (Chromium's `::details-content` box sits between `<details>` and the
  `display:contents` children, so the nav's `gap:0.5rem 1rem` never applies)
  and the one-line fix; it was not applied.
- **Verified fix.** Injected into a local browser only:
  `.nav-menu::details-content { display: contents; content-visibility: visible; }`
  turns every gap into 16 px (the intended 1rem) in both languages.
- **Location.** `src/assets/base-css.js:35`.
- **Fix.** Add the rule inside a `@media (min-width:921px)` block, so the
  phone menu (the same `<details>`, which becomes a dropdown below 920 px) is
  untouched; keep `content-visibility: visible`, which
  `.claude/rules/content.md` says the desktop nav depends on. `base-css.js` is
  not one of the CSP-hashed scripts, so no digest changes. Add a Playwright
  check to the local browser tests (CI-1) or a text check in `test-wording`
  that the rule is present.

### UI-2 (Medium): text faded with `opacity` falls below AA, and `test-contrast` cannot see it

- **Evidence.** axe (light mode) flags `.nws-note` on `/es/weather`,
  `/es/hourly`, `/es/water/san-jacinto-sheldon` and
  `/es/water/east-fork-new-caney` (effective `#697987` on `#eef2f6`,
  3.98:1, 13.6 px) and `.psite` on `/air` and `/es/air` (effective `#73818f`
  on white, 3.98:1, 12.5 px). Both are `var(--muted)` (`#5a6b7b`, which
  passes) multiplied by `opacity:0.9` / `0.85`
  (`src/assets/base-css.js:73`, `src/features/air.js:540`).
  The same mechanism reaches white text on the coloured panels, which axe
  cannot measure on gradients. The 2026-11-10 fix tuned each panel's light
  stop to just clear 4.5:1 for pure white (`#1e8649` 4.60, `#90710f` 4.61,
  `#cc490f` 4.64, `#9146ff` 4.64, `#c15416` 4.62, `#a86412` 4.67, `#d44230`
  4.54, `#6b7585` 4.66). White at `opacity:0.95` on those stops computes to
  4.24–4.39:1:
  - `.status-sub` (`alerts.js:177`): 4.32 on the green no-alerts panel,
    4.24 on the red alert panel;
  - `.status-sub` (`burnban.js:727`): 4.32 green, 4.33 ban, 4.39 unknown;
  - `.aqi-sub` (`air.js:527`): 4.32–4.34 on Good, Moderate, USG and Very
    Unhealthy;
  - `.tb-detail` (`home.js:418`): 4.39 on the homepage's tropics-watch
    banner.
  The hub hero's faded lines pass (`.hub-line` 5.22:1, `.hub-eyebrow`
  4.53:1 on `--btn`).
- **Why it matters.** These are the status sentences on the alerts,
  burn-ban, air and home pages. `test-contrast` "measures the real rules"
  but `grep -i opacity scripts/test-contrast.mjs` finds nothing, so it
  passes all of them.
- **Fix.** Replace text `opacity` with a solid colour that passes (white on
  the panels; `var(--muted)` unfaded for the notes), and keep `opacity` for
  non-text only. Teach `test-contrast` to multiply any `opacity` on a text
  rule into its colour before measuring, and mutation-test it by restoring
  one `opacity:0.95`.

### UI-3 (Medium): English passages on Spanish pages are not marked `lang="en"`

- **Evidence.** On the saved `/es` pages, visible English outside any
  `lang="en"` element: NWS forecast prose on `/es/weather` (eight
  passages, "Sunny. High near 61, with temperatures falling to around 57…"),
  English news headlines on `/es` and `/es/news`, the 17 English tool
  descriptions on `/es/mcp`, and untranslated school titles on
  `/es/calendar`. The only English text marked `lang="en"` is NOAA's impact
  statements on the gauge pages (`src/features/gauge.js:320`) and the
  language link (`src/chrome.js:23`).
- **Why it matters.** WCAG 2.2 SC 3.1.2 (Language of Parts, AA). A screen
  reader on a `lang="es-MX"` page reads this English with Spanish
  pronunciation. Keeping agency prose in English is the site's rule
  (`.claude/rules/content.md`); marking it is the missing half.
- **Fix.** Wherever a Spanish render prints third-party English (NWS
  detailed forecasts and alert text, news titles, untranslated event titles
  from `translateEvent()`'s English fallback, MCP tool descriptions), wrap
  it in `<span lang="en">` (or put `lang="en"` on its container), gated on
  `lang === "es"`. A check in `test-wording` can assert that the known
  English fields carry it.

### UI-4 (Medium): scrolling tables and the hourly strip cannot be reached by keyboard

- **Evidence.** axe `scrollable-region-focusable` (serious) on 20 pages, 43
  nodes, light and dark: `.hourly` on `/weather` and `/es/weather`, and
  `.tbl-wrap` on `/air`, `/fishing`, `/history`, `/pollen`, `/rain` and the
  gauge pages in both languages.
- **Why it matters.** WCAG 2.1.1 (Keyboard, A). A keyboard user cannot
  scroll a region that holds no focusable element, so columns past the edge
  (for example "USGS flow" on the gauge tables at 390 px) are out of reach.
- **Fix.** Give each scroll wrapper `tabindex="0"`, `role="region"` and an
  `aria-label` naming the table (both languages), plus a visible focus
  style. One helper in `src/chrome.js` used by every table wrapper keeps it
  consistent.

### UI-5 (Low): `/weather` and `/developers` scroll sideways at 320 px

- **Evidence.** At 320 px wide, `document.scrollWidth` is 332 on `/weather`
  and `/es/weather` and 368 on `/developers` and `/es/developers`; no page
  overflows at 390 or 1280. Causes: on `/developers`, the badge snippet
  `<img src="https://crosbynews.com/badge.svg" …>` is one unbreakable string
  in a list item; on `/weather`, the "Sun, air and pollen" `dl.facts` grid
  (300 px of content in 256) and the "Rain in the forecast" block (316 in
  288) do not shrink.
- **Why it matters.** 320 CSS px is WCAG 1.4.10 Reflow's test width (a
  1280 px window at 400% zoom), and the project's standing rule is that
  pages work on phones.
- **Fix.** Put code snippets in `<code>` with `overflow-wrap:anywhere` (or a
  scrolling `<pre>`); give the facts grid `minmax(0, 1fr)` columns or stack
  label and value under 360 px. Add 320 to whatever width check UI-1's test
  adds.

### UI-6 (Low): small accessibility items axe reports

- `/hourly` (both languages): each condition icon's `alt` repeats the text
  beside it (`image-redundant-alt`, 96 nodes). Use `alt=""` there.
- `/pollen` (both): the first `<th>` of a table is empty
  (`empty-table-header`). Give it a visually hidden label.
- `/methods` (both): several `.link-row` landmarks share the label "Pages
  this section covers" (`landmark-unique`). Name each by its section.
- `/` and `/es`: the hero `<section class="hub-hero">` has no heading (the
  only messages the Nu HTML checker reported on all 60 pages, info level).
  Use a `div`, or label the section.
- 24 pages use 11.5 px text for secondary labels ("Feels 47°" on the hourly
  strip, the hub eyebrow, source lines). Not a WCAG failure; worth 12 px.

### UI-7 (Low): the same forecast period shows two different rain chances

- **Evidence.** `/weather` "Rain in the forecast": "Wednesday Night 17%",
  "Friday 16%", "Saturday 16%". The 7-day section on the same page prints
  NWS's own text for those periods: "Chance of precipitation is 20%". NWS's
  API carries 17, 16, 16 in `probabilityOfPrecipitation` while its text rounds
  to the nearest 10 (checked against `gridpoints/HGX/75,101/forecast`,
  07:57 UTC), so the site copies faithfully; the reader still sees two
  numbers.
- **Fix.** Round the displayed chance to the nearest 10 as NWS's text does
  (the API value can stay raw in `/api/weather`), or print NWS's figure from
  the text when present. `docs/pages/weather.md` should say which.

### SEO-2 (Medium): the calendar's Event markup puts away games in Crosby and marks non-events as events

- **Evidence (`/calendar` JSON-LD, 07:52 UTC).** 25 `Event` nodes. "CMS 7th
  Grade Boys Basketball @ Cleveland MS" has
  `location.name: "Cleveland Middle School, 2000 E Houston St, Cleveland, TX
  77327, USA"` and `location.address.addressLocality: "Crosby"`. The address
  is hard-coded for every event (`src/features/calendar.js:255-262`: "the
  address is honest even for venue-less all-day events"), so every away game
  is published to search engines as taking place in Crosby, the problem the
  2026-08-27 audit (a.20) fixed in the page text but not here. The nodes also
  include "End of Grading Period", "National Special Education Day", "STAAR/EOC
  Test", "CHS Tutorials" and a twelve-day dress-up theme, each as an
  `EventScheduled` at "Crosby Independent School District".
- **Why it matters.** `.claude/rules/content.md`: "JSON-LD stays honest".
  schema.org defines an Event as "an event happening at a certain time and
  location, such as a concert, lecture, or festival"; a grading-period
  deadline is not one, and a wrong locality is a false statement.
- **Fix.** Use the feed's location as given: put the full string in
  `address` (schema.org accepts `address` as text) or parse the locality,
  and never default a located event to Crosby. Emit `Event` only for
  entries with a time and a venue (games, concerts, ceremonies), or drop the
  markup. Pin in `scripts/test-calendar-keys.mjs` with the Cleveland row.

### DOC-2 (Low): Speed Brain is refused on every page, and the zone doc says the opposite

- **Evidence (Playwright, bot User-Agent, 08:36–08:37 UTC).** The zone has
  Speed Brain on (`settings/speed_brain`: `on`), so every page sends
  `speculation-rules: "/cdn-cgi/speculation"`. Loading `/` and pressing on
  the "Alerts" nav link made Chromium fetch `/cdn-cgi/speculation` and then
  prefetch `/alerts` with `Sec-Purpose: prefetch`. Cloudflare answered the
  prefetch itself: `503`, empty body, no Worker headers (no CSP, ETag or
  `x-cache`), and `cf-speculation-refused: prefetch refused: disabled for
  worker requests`. Every page on this site is a Worker request, so every
  prefetch is refused this way.
- **Why it matters.** `docs/ops/cloudflare-zone.md` ("Speed Brain is ON")
  says the feature "makes visitors' browsers speculatively prefetch
  same-origin links" and that "the origin sees GETs for pages nobody
  opened… any future traffic counting must account for it". Neither holds:
  nothing is prefetched and the Worker never sees these requests, so the
  page counts in `hits` are not inflated (consistent with `hits` holding no
  503 rows). What the feature does do is add a header to every response and
  a refused request to each link press, for no speed benefit.
- **Fix.** Correct `docs/ops/cloudflare-zone.md` with this evidence. Owner
  decision whether to turn Speed Brain off (zone setting `speed_brain`;
  the doc notes it is a dashboard action), which also removes the
  `speculation-rules` header.

### SEC-2 (Low): Email Obfuscation and two other HTML-rewriting features are on at the zone

- **Evidence.** Zone settings (about 08:20 UTC): `email_obfuscation` on,
  `automatic_https_rewrites` on, `replace_insecure_js` on, each with
  `modified_on: null` (never changed from Cloudflare's default). Today they change nothing: `/contact` fetched
  back to back with an iPhone Safari User-Agent and with the bot
  User-Agent is byte-identical (16,078 bytes), the JSON-LD `email` field is
  intact, and no `cdn-cgi` script or `email-protection` link appears on `/`
  or `/contact`.
- **Why it matters.** `docs/ops/cloudflare-zone.md` names Email Obfuscation
  as the feature that would corrupt the homepage JSON-LD and inject a
  script the CSP hashes do not cover. The site's whole privacy and CSP
  posture rests on the edge not rewriting bytes; these three are standing
  permissions to do so, kept off only by the current behaviour of
  Worker-generated responses.
- **Fix.** Owner decision: turn the three off (no page needs them: every
  link is already `https`, and there is no third-party JavaScript to
  replace), and record the state in `docs/ops/cloudflare-zone.md`. The
  browser-versus-bot byte diff above belongs in `/verify-site`.

### SEO-3 (Low): no page sets `og:locale`

- **Evidence.** All 60 pages carry `og:title`, `og:description`,
  `og:image`, `og:url` (equal to the canonical), `og:type`,
  `og:site_name` and Twitter tags; none carries `og:locale` or
  `og:locale:alternate`.
- **Why it matters.** Without it, link previews treat the 30 Spanish pages
  as `en_US`.
- **Fix.** In `sharedHead()`: `og:locale` `en_US` or `es_MX` by language,
  and the other as `og:locale:alternate`.

### PERF-1 (Low): `/rain` reads the whole rain table three times per request, once by mistake

- **Evidence.** Cloudflare's D1 analytics for Nov 23–29 (GraphQL
  `d1QueriesAdaptiveGroups`, read about 08:25 UTC): of 47.7 M rows read that week,
  37.7 M came from three `rain_readings` statements, each reading about
  73,000 rows per run (the whole table): the single-day total (198 runs),
  the month rollup (165) and the wettest-days list (152). The single-day
  query should not scan at all: `EXPLAIN QUERY PLAN` for
  `… FROM rain_readings WHERE station = ? AND day = ?` answers
  `SEARCH rain_readings USING PRIMARY KEY (station=?)`, and running it once
  returned 96 rows with `rows_read: 72977`. The `(station, day)` index
  (`migrations/0004_rain.sql:13`) exists but is not chosen, and there is no
  `sqlite_stat1` (no `ANALYZE` has run).
- **Why it matters.** Not cost: the whole database read 0.8% of the Paid
  plan's 25 billion included rows. It is latency and growth: `/rain` had the
  slowest TTFB after the homepage in the sweep (0.31 s, `/es/rain` 0.29 s),
  the MCP `get_rainfall` tool shares the loader (`.claude/rules/mcp.md`),
  and the table grows about 35,000 rows a year.
- **Location.** `src/features/rain.js:103-106` (the `td` query in
  `loadRain()`).
- **Fix.** Query today by instant range, which the primary key serves:
  `WHERE station = ? AND at > ? AND at <= ?` from `ctMidnight(todayDay)` to
  the latest reading (the 1-hour and 24-hour windows already do this and
  never appear in the top list). Keep summing at request time, as
  `.claude/rules/data.md` requires; the two `GROUP BY day` scans are
  inherent to that rule and fine for years. A migration that runs
  `PRAGMA optimize` would also let the planner use the index. Pin with a
  test that asserts the query's plan (`EXPLAIN QUERY PLAN` works on the
  SQLite the tests already use).

### SEC-3 (Medium): the deploy job runs a floating Wrangler and floating Action tags beside the deploy token

- **Evidence.** `.github/workflows/deploy.yml`: the `deploy` job runs
  `cloudflare/wrangler-action@v4` twice with `wranglerVersion: "4"` and
  `CLOUDFLARE_API_TOKEN`, after `actions/checkout@v7`, and has no `npm ci`
  step. The log of the latest production deploy (run 46219362006, job
  "Deploy to Cloudflare Workers", 2026-11-29 03:14 UTC) shows what follows:
  `npx canceled due to missing packages … ["wrangler@4.169.0"]`, then
  `npm i wrangler@4` ("added 77 packages"), then "✅ Using Wrangler
  4.169.0". The lockfile pins 4.156.0, which is what the "Build check
  (dry-run)" job installed and tested. All four Actions (`actions/checkout@v7`,
  `actions/setup-node@v7`, `cloudflare/wrangler-action@v4`,
  `anthropics/claude-code-action@v1`) are referenced by moving tags.
  `docs/ops/github-security.md:23-26` states the threat model as "supply-chain
  compromise of the deploy token" and says "the three floating Action tags
  matter as much as npm — same job, same secrets", and that how the action
  installs Wrangler "is not established here".
- **Why it matters.** A compromised Wrangler release or retagged Action
  executes with the token that can rewrite the site, and the version that
  deploys is not the version CI checked.
- **Fix.** Set `wranglerVersion` to the exact lockfile version (and keep
  them in step: a check in "Syntax check" that compares
  `deploy.yml`'s `wranglerVersion` with `package-lock.json` is a few lines of
  Node). Pin each Action to a full commit SHA with the tag as a comment;
  `.github/dependabot.yml` already updates `github-actions` monthly and keeps
  SHA pins current. Update `docs/ops/github-security.md` and
  `docs/ops/ci-cd.md` ("`wranglerVersion` pin"). Do not rename the two
  required jobs.

### SEC-4 (Low): the Web Push subscription store has no bound

- **Evidence (`src/router.js:444-458`, `src/push.js`).** `POST
  /api/push/subscribe` takes any JSON whose `endpoint` passes
  `pushEndpointAllowed()` and stores `{endpoint, keys, added}` under
  `push:<hash>`. Three gaps:
  - `keys` is stored as sent, with no shape or size check, and is never
    used: the design sends an empty wake-up (`src/push.js:1-7`, `sendPush`
    posts no body).
  - The allowlist accepts any host under `googleapis.com`
    (`src/push.js:32`), not only Firebase's push host.
  - `pushSevereAlerts()` reads one `list({ prefix: "push:" })` page with no
    cursor (`src/push.js:118`), so past 1,000 subscriptions the rest are
    never notified; fake entries would crowd out real ones. There is no
    rate limit on the route (the zone's only rate-limit rule covers `/mcp`).
  KV holds four subscriptions today, so nothing is wrong yet.
- **Why it matters.** It is the only public route that writes to KV, and
  the feature is for tornado and flash-flood warnings.
- **Fix.** Store only `endpoint` and `added` (drop `keys`, or validate it as
  two short base64url strings); narrow the Google pattern to
  `fcm.googleapis.com`; page through `list()` with its cursor; and add
  `/api/push/subscribe` to the existing zone rate-limit rule's expression
  (one rule can match both paths). Pin the allowlist and the paging in a
  test.

### API-3 (Low): `/api/*` ETags come from the feed's `updated` stamp, not the body

- **Evidence.** `src/router.js:832-860`: the ETag seed for `/api/weather` is
  `${updated}|${ctDate()}`; most other routes use `updated` alone. The
  `/api/weather` body includes `current`, chosen by the clock from the
  hourly periods (`currentHourly()`), and the current-hour UV. Pages
  (`.claude/rules/content.md`: "ETags are a digest of the bytes") and the
  discovery documents (`bodyEtag()`, `src/router.js:811`) hash the bytes.
- **Why it matters.** When NWS is down, the cron keeps the last good
  snapshot and `updated` stops moving, so a client revalidating with
  `If-None-Match` is told 304 for hours while `current` has moved on. A
  deploy that changes the response shape also keeps old ETags until the
  next tick.
- **Fix.** Hash the serialized body with `bodyEtag()` for every `/api/*`
  route (about 15 KB of SHA-1 per request), and extend `test-freshness`,
  which already tests "a 304 only for matching bytes" for pages.

### CI-4 (Low): scheduled workflows run hours late, and one News fallback slot a day is dropped

- **Evidence (Actions API, last runs).** `pollen-watch.yml` is scheduled
  `0 17 * * 1-5` and its comment says "noon CDT / 11am CST"; its last ten
  runs started between 22:17 and 03:06 UTC, 5–10 hours late.
  `news-fallback.yml` is scheduled three times a day (`17 9,15,21 * * *`)
  and ran eight times in four days (about 02:00–03:40 and 17:30–19:00 UTC),
  so one slot a day never ran and the others were 3–6 hours late. All runs
  succeeded.
- **Why it matters.** Both are backstops, so lateness is tolerable; but the
  timing the comments and `docs/pages/pollen.md` reason from does not hold.
  GitHub documents that scheduled runs are delayed under load, worst at the
  top of the hour, and may be dropped.
- **Fix.** Move Pollen watch off minute 0 (for example `23 17 * * 1-5`),
  and correct both workflows' comments to say runs can be hours late. If the
  news fallback's timing matters, the Worker's own cron can check the news
  snapshot's age and record it on `/api/health` instead.

### CI-5 (Low): `pollen-watch.yml` puts a value read from the live site into a shell line

- **Evidence.** The "Report result" step interpolates
  `${{ steps.compare.outputs.served }}` and `…advertised` directly into
  `run:` (`.github/workflows/pollen-watch.yml`, last step). `advertised` is
  rebuilt from digits by `.github/scripts/pollen-watch.mjs:102-107`, so it is
  safe; `served` is `countDate` from `https://crosbynews.com/api/pollen`
  printed unchecked (`:147`, `:159`), into both `$GITHUB_OUTPUT` and that
  shell line. The step before it already passes the same values through
  `env:`.
- **Why it matters.** Only someone who controls the site's API response
  could use it, so this is hardening. It is the pattern GitHub's hardening
  guide warns about, in a job holding `issues: write`.
- **Fix.** Validate `served` against `^\d{4}-\d{2}-\d{2}$` (else `none`) in
  the script, and read both values from `env:` in "Report result".

### DOC-1 (Low): two docs still describe the burn-ban refresh as every four hours

- **Evidence.** `README.md:148` lists "the burn-ban status (~4h)" among the
  slower cadences, and `docs/pages/burnban.md:275` says an entry is refreshed
  "instead of waiting out the 4-hour gate". `src/cron.js:14-16` says the
  four-hour
  gate was removed on 2026-11-16 (burnban runs every tick), `/burn-ban` says
  "rechecked every 15 minutes", and `docs/pages/burnban.md:155` and the
  `/kv` skill agree with the code.
- **Fix.** Correct both lines in the PR that touches either file.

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

`CLAUDE.md`: "One change per PR, verified live before the next. An audit's
non-critical findings share one PR, two at most." Nothing here is high
severity, so the batches below are the two that rule allows, plus the
owner's zone decisions, which are not repository changes.

0. **Owner decisions first (zone settings, no PR):** SEC-1 (turn NEL off,
   or keep it and disclose it), SEC-2 (turn off Email Obfuscation,
   Automatic HTTPS Rewrites and Replace Insecure JS, or leave them) and
   DOC-2 (keep or turn off Speed Brain). Each is
   a production change made in the dashboard or by `PATCH` to the zone
   settings, so it needs the owner's word. The doc updates they need ride in
   batch 1.
1. **Site code, content and accessibility** (`src/`, its tests, `docs/pages/`,
   `docs/endpoints/`, `docs/ops/cloudflare-zone.md`, the rules files each
   finding names): DATA-1, DATA-3, DOC-2 (the doc half), UI-1 to
   UI-7, SEO-1 to SEO-3, LIVE-1 to LIVE-3, API-1 to API-3, PERF-1, SEC-4,
   DOC-1. Large; if the fixing session treats DATA-1 as critical (its page
   text becomes false on Dec 1), it can ship alone first. UI-2 changes
   `src/assets/base-css.js` and feature CSS but none of the three
   CSP-hashed scripts, so no digest changes.
2. **CI, supply chain and the news routine** (`.github/`, `package*.json`,
   `.gitignore`, `scripts/fetch-news.mjs`, `scripts/test-fetch-news.mjs`,
   `CLAUDE.md`, `docs/ops/ci-cd.md`, `docs/ops/github-security.md`,
   `docs/ops/news-pipeline.md`): SEC-3, CI-1 to CI-5, DATA-2. Decide PR #311
   first (land it, or close it and fold its resolver into this batch): it
   edits the same routine file, and API-2's `guid` note applies to it.

Any new test goes into `.github/workflows/deploy.yml` (`CLAUDE.md`, Tests),
and each check should be mutation-tested as `CLAUDE.md` describes.

## Checked and clean

Details and times are in the process log; this is the list.

- Local gates: syntax over `src/`, all 32 check and test scripts, `npm ci`
  (0 vulnerabilities), `wrangler deploy --dry-run`.
- All 60 sitemap pages: 200, one `<h1>`, `Vary: Accept`, ETag
  revalidation to 304, HEAD, Markdown by `?format=md` and by `Accept`, 405
  on PUT, self-canonical, reciprocal `en-US`/`es-MX`/`x-default`
  alternates, unique descriptions of 50–160 characters, Brotli/gzip/zstd,
  HTTP/3 advertised.
- The 38 non-page routes from `/verify-site`: 200 with correct types; the
  agent-skills digest matches the served SKILL.md.
- Redirects (one hop, query kept), trailing slashes, 404s, the `/mcp` and
  `/es/mcp` method exemptions, CORS and preflight on `/api/*`.
- Every feed against its upstream: NWS forecast, hourly and alerts; NWPS
  stages and thresholds for six gauges; NHC storms and outlook; AirNow;
  HHD pollen; Forest Service burn ban (Harris and neighbours) and the
  history row; TranStar incidents and closures; Crosby ISD iCal; USGS rain
  to the hundredth; USGS fishing stations. The EPA UV 404 is the documented
  nightly gap.
- `/api/health`, `cron_status`, the KV key set, MCP shard folding.
- D1: migrations, row counts, rain readings on all five daylight-saving
  days (100 and 92), no duplicate readings, pollen and alert rows match
  their sources, `hits` holds only closed-set labels.
- Every `/api/*` body validates against `/openapi.json`.
- MCP: legacy and modern eras, 17 tools called, argument validation, error
  codes, batches, SSE refusal, both server cards, the AI catalog, the
  registry's latest version (1.10.0).
- RSS well-formed with valid dates; the API catalog linkset.
- Browser: no console errors, no CSP violations, no third-party requests,
  no cookies, no overflow at 390 or 1280 px; every inline script matches a
  CSP hash; the HTML validates; JSON-LD parses and is honest apart from
  SEO-2; Lighthouse 100/100/100/100 on five pages.
- Edge: no rewriting for a browser User-Agent (byte-identical), no
  Browser Integrity Check blocking of agents, rulesets as documented, DNS,
  CAA, DMARC, DNSSEC, certificates valid to February 2027, TLS 1.0/1.1
  refused at the zone.
- Code: SQL binding, HTML escaping, admin-key handling, both proxies.
- Usage is far inside every Workers Paid allowance.
- GitHub: last 100 runs green, no open code-scanning or Dependabot alerts,
  `claude.yml` matches its rule.

## Not checked, and why

- **Upstreams from the deployed Worker.** `CLAUDE.md`'s recipe (a temporary
  `/debug-<name>-canary` route and `wrangler deploy`) is a deploy, which this
  audit excluded. Upstreams were read from the container instead; Google
  News, which refuses Worker IPs, was not fetched at all.
- **TLS from the client side.** The session proxy re-terminates TLS, so
  `openssl s_client` would describe the proxy. The zone API (minimum TLS,
  TLS 1.3, certificate packs) stood in.
- **Secret-scanning alerts.** `GET …/secret-scanning/alerts` is refused by
  the session's GitHub proxy (403, "Access to this GitHub API path is not
  permitted through this proxy").
- **An active alert, and Web Push end to end.** No NWS alert was active,
  so the alert banner, `/alerts.xml` items and push dispatch were reviewed
  in code only; subscribing a test browser would write to production KV.
- **The admin views.** `/news?admin=…`, `/api/site-usage` and
  `/api/mcp-usage` need `ADMIN_KEY`; not used. #312's usage checks remain
  open.
- **The owner's two tunnel hostnames** (other projects, deliberately unnamed
  in the 2026-11-09 audit) were not requested.
- **Safari/WebKit.** Only Chromium is installed here; no WebKit or real
  iPhone rendering was done.
- **Spanish quality.** English passages were detected mechanically; the
  quality of the Spanish itself was not reviewed by a native speaker.
- **A question for the owner, not a finding:** the Cedar Bayou table shows
  Harvey's crest with NOAA's flow (45,125 cfs) beside USGS's (10,600 cfs,
  confirmed from USGS's peak record). Showing both unmerged is the rule;
  whether to say why they can differ fourfold is a content decision.
- **Real-user performance.** TTFB was measured through the session proxy
  from one region; Lighthouse is a lab test.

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
- **08:07–08:10 Phase 4, contracts.**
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
- **08:10–08:18 Phase 5, browser** (Playwright Chromium, bot User-Agent,
  service workers blocked; `tools/browse.cjs`). Each of the 60 pages loaded
  once at 390×844, then resized to 320 and 1280, with axe-core 4 run at 320
  in light and in dark mode.
  - No horizontal overflow at 390 or 1280; at 320, UI-5.
  - Console: no errors (only Playwright's own "Service Worker registration
    blocked" warning). CSP violations: 0. Third-party requests: none.
    Cookies: none. The privacy claims hold in the browser.
  - CSP against the bytes: every inline script on the 60 saved pages hashes
    to one of the three published digests (the third is the news admin
    script, served only on the admin view); no inline event handlers; one
    identical CSP on every page.
  - Nu HTML checker (`vnu.jar`, local): 60 pages valid; two info notes
    (UI-6).
  - JSON-LD: 84 blocks, all parse; `/es` pages reuse the English `@id`s,
    which is right; no forecast, rating or FAQ types. SEO-2.
  - axe: UI-2, UI-4, UI-6. Spanish text: UI-3.
  - Desktop nav measured: UI-1. Screenshots read: home (phone and desktop),
    `/weather`, a gauge page; UI-7 found there. The gauge table's Harvey row
    shows NOAA 45,125 cfs beside USGS 10,600 cfs; USGS's peak record
    (10,600 cfs at 59.06 ft, 2017-08-28) confirms the site's USGS figure,
    and showing both agencies unmerged is the documented rule
    (`.claude/rules/data.md`). Noted under "Not checked" as a question for
    the owner, not a finding.
- **08:18–08:21** Lighthouse 12 (phone emulation, bot User-Agent) on `/`,
  `/weather`, `/water/cedar-bayou-crosby`, `/calendar`, `/es/rain`: 100 in
  performance, accessibility, best practices and SEO on all five; LCP
  0.8–0.9 s, CLS 0, TBT 0–50 ms. The only sub-audits under 0.9: a proxied
  NWS icon cached one day and served as PNG (9 KiB), and DOM size on the
  gauge page. Not findings.
- **08:21** Open Graph on all 60 pages: complete except `og:locale`
  (SEO-3).
- **08:20–08:24 Phase 7, zone, DNS and TLS** (Cloudflare API, GET only,
  with the zone token).
  - Settings: SSL `strict`, minimum TLS 1.2 (so TLS 1.0 and 1.1 are
    refused, which settles the question the 2026-11-10 triage left open),
    TLS 1.3 with 0-RTT, HTTP/3 and HTTP/2 on, HSTS 2 years with
    `includeSubDomains` and no `preload` (as decided), Brotli and Early
    Hints on, Rocket Loader, Mirage, Polish, minify, Hotlink Protection and
    Always Online off, security level medium, Browser Integrity Check on,
    ECH and post-quantum key exchange on, Speed Brain on (documented), NEL
    on (SEC-1). Email Obfuscation, Automatic HTTPS Rewrites and Replace
    Insecure JS on (SEC-2).
  - Browser Integrity Check does not stop agents: `/api/weather`, `POST
    /mcp` and `/weather` answer 200 with no User-Agent and with
    `python-requests`, `Go-http-client` and `node` User-Agents.
  - Edge rewriting, by bytes, with an iPhone Safari User-Agent and an HTML
    `Accept` (the four browser-User-Agent requests of this audit, 08:21–08:22
    UTC, `/contact` and `/`): byte-identical to the bot fetch, no
    `cloudflareinsights`, `challenge-platform` or `cdn-cgi` script, no
    `set-cookie`.
  - Rulesets: exactly the three `docs/ops/cloudflare-zone.md` describes
    (the www and plain-HTTP redirect to `https://crosbynews.com` with the
    query kept, the `/mcp` rate limit at 100 per 10 s with the JSON-RPC
    `-32000` body, the skip for `160.79.104.0/21`).
  - DNS (26 records): MX and DKIM point at iCloud, SPF `~all` (settled),
    DMARC `p=reject` with two `rua`, CAA allows Let's Encrypt, Google,
    SSL.com and Sectigo with an `iodef`, the two DNS-AID SVCB records,
    two `_acme-challenge` TXT records (`CLAUDE.md` says leave them), and two
    proxied tunnel hostnames for the owner's other projects, which the
    2026-11-09 audit records and deliberately leaves unnamed; this audit
    did not request them. DNSSEC active (algorithm 13).
  - Certificates: an advanced pack and the universal pack, both Google Trust
    Services (RSA and ECDSA), expiring 2027-02-21 and 2027-02-07, and a
    Sectigo backup to 2027-02-16; all `active` and renewed by Cloudflare.
    `openssl` from the container would see the session proxy's
    certificate, so the API is the source here.
  - Speed Brain: DOC-2 (tested at 08:36–08:37, after the first draft of this
    file had assumed prefetches reach the Worker; they do not).
- **08:24–08:26 Phase 8, cost** (Cloudflare GraphQL analytics, read only,
  Nov 23–29; allowances from developers.cloudflare.com/workers/platform/pricing,
  updated Oct 30, 2026). The account runs other Workers; only this site's
  figures are recorded here.

  | Metric (this Worker, its KV namespace, `crosby-record`) | 7 days | ≈ month | Paid plan includes | Share |
  |---|---|---|---|---|
  | Worker requests | 63,215 | 271,000 | 10 M | 2.7% |
  | Worker CPU | 284 s | 1.22 M ms | 30 M ms | 4% |
  | Worker errors | 0 | | | |
  | KV reads | 45,004 | 193,000 | 10 M | 1.9% |
  | KV writes | 26,503 | 114,000 | 1 M | 11% |
  | KV deletes | 15,974 | 68,000 | 1 M | 7% |
  | KV lists | 672 | 2,900 | 1 M | 0.3% |
  | D1 rows read | 47.7 M | 205 M | 25 B | 0.8% |
  | D1 rows written | 110,599 | 474,000 | 50 M | 0.9% |

  Nothing is near an allowance. About four in five KV writes are the MCP
  usage shards (the cron writes roughly 670 a day); KV writes are the first
  line that would reach its allowance if MCP traffic grew about ninefold.
  The D1 reads led to PERF-1.
- **08:26–08:31 Phases 9 to 11. Code review**, targeted at what the earlier phases
  pointed to and at the standing risks:
  - SQL: every statement uses `prepare().bind()`; the only interpolated
    fragments are constants (`DAILY` in `rain.js`, a fixed county list sent
    to ArcGIS in `burnban.js:51`). No injection path.
  - Escaping: every upstream field traced into HTML goes through `esc()`
    (alert description and instruction through `nl2br()`, which escapes
    first, `src/lib/format.js:15`); the unescaped interpolations grep finds
    are in Markdown renderers, where the existing `decodeEntities()` and
    `safeAreaName()` guards apply.
  - Admin routes: constant-time compare (`src/features/news.js:60`), inert
    without the secret (503), 401 otherwise, `no-store` on the reports.
  - Proxies: `/icons/*` reaches only `api.weather.gov/icons/…` (the URL
    parser resolves dot segments before the prefix check) and maps upstream
    4xx to 404; `/radar-image` fetches two fixed files. Neither is an open
    proxy.
  - Push: SEC-4. ETags: API-3.
- **Docs (phase 10).** Every public route has a doc under
  `docs/endpoints/` (including the hidden `.well-known/` folder). The `/kv`
  skill's key list matches production. Stale: DOC-1, and `CLAUDE.md`'s
  "pure Node" line (CI-1). The other docs a fix must touch are named in each
  finding.
- **Repository and CI (phase 11).** The last 100 workflow runs
  all succeeded (CI/Deploy 26, News fallback 21, Pollen watch 8, Claude 2,
  CodeQL and AI scanning on each PR). Open code-scanning alerts: 0; open
  Dependabot alerts: 0. Run timing: CI-4. `claude.yml` matches
  `.claude/rules/ci.md` (`allowed_bots` is exactly `github-actions[bot]`, the
  job `if:` admits a bot only on `issues`/`opened` with the `pollen-watch`
  label). `${{ }}` in `run:` blocks: CI-5 (`news-fallback.yml` interpolates
  only the dispatch boolean `inputs.force`, which needs write access to
  set). Supply chain: SEC-3.
- **08:31–08:36** Summary, index, proposed PR batches, the checked and
  not-checked lists, and re-run commands.

## Re-run commands

The helper scripts lived in the session's scratchpad and are gone; these
are the parts worth repeating. Every live request uses the bot User-Agent:

```bash
UA='Mozilla/5.0 (compatible; CrosbyNewsVerifyBot/1.0; +https://crosbynews.com/)'
```

Every page, every check (status, `<h1>`, 304, Markdown, 405):

```bash
for u in $(curl -s -A "$UA" https://crosbynews.com/sitemap.xml | grep -o '<loc>[^<]*' | cut -c6-); do
  e=$(curl -s -A "$UA" -H 'Accept: text/html' -D - -o /tmp/p "$u" | tr -d '\r' | awk -F': ' 'tolower($1)=="etag"{print $2}')
  printf '%s %s %s %s %s\n' "$(curl -s -A "$UA" -H 'Accept: text/html' -o /dev/null -w '%{http_code}' "$u")" \
    "$(curl -s -A "$UA" -H "If-None-Match: $e" -o /dev/null -w '%{http_code}' "$u")" \
    "$(curl -s -A "$UA" -H 'Accept: text/markdown' -o /dev/null -w '%{content_type}' "$u")" \
    "$(curl -s -A "$UA" -X PUT -o /dev/null -w '%{http_code}' "$u")" "$u"
done   # expect: 200 304 text/markdown 405 (the /mcp pages: no ETag; PUT /es/mcp 404)
```

LIVE-1 (methods on non-page routes; expect 405 once fixed):

```bash
for p in /api/health /api/weather /llms.txt /robots.txt /openapi.json /alerts.xml /badge.svg /manifest.json /sw.js /sitemap.xml; do
  echo "$p $(curl -s -A "$UA" -X DELETE -o /dev/null -w '%{http_code}' https://crosbynews.com$p)"; done
```

SEC-1 and SEC-2 (zone state, GET only; then the bytes):

```bash
for s in nel email_obfuscation automatic_https_rewrites replace_insecure_js speed_brain; do
  curl -s -H "Authorization: Bearer $CLOUDFLARE_ZONE_API_TOKEN" \
    "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/settings/$s" | jq -c '.result | {id, value}'; done
curl -s -A "$UA" -D - -o /dev/null https://crosbynews.com/ | grep -i '^nel:'
BUA='Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
cmp <(curl -s -A "$UA" -H 'Accept: text/html' https://crosbynews.com/contact) \
    <(curl -s -A "$BUA" -H 'Accept: text/html' https://crosbynews.com/contact) && echo identical
```

PERF-1 (the plan should name the index, or the query should use `at`):

```bash
npx wrangler d1 execute crosby-record --remote --json --command "EXPLAIN QUERY PLAN SELECT SUM(inches) FROM rain_readings WHERE station = '08072000' AND day = '2026-11-29'"
```

UI-1 (Playwright, 1280 px; gaps should read 16 once fixed, 4.1 before):

```js
const links = [...document.querySelectorAll(".topbar nav .nav-links a")].filter(a => a.getBoundingClientRect().width);
links.slice(1).map((a, i) => Math.round(a.getBoundingClientRect().left - links[i].getBoundingClientRect().right));
```

UI-2 (effective contrast of faded white text on a panel's light stop):

```bash
python3 -c "
def L(h):
    c=[(int(h[i:i+2],16)/255) for i in (0,2,4)]; c=[x/12.92 if x<=0.04045 else ((x+0.055)/1.055)**2.4 for x in c]
    return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
bg='1e8649'; a=0.95; fg=''.join('%02x'%round((a*255+(1-a)*int(bg[i:i+2],16))) for i in (0,2,4))
print((L(fg)+0.05)/(L(bg)+0.05))"   # 4.32; must be >= 4.5
```

Accessibility and HTML: axe-core 4 injected into each page in Playwright
(light, then `emulateMedia({colorScheme: "dark"})`), and the Nu checker run
locally from the `vnu-jar` npm package (`java -jar vnu.jar --skip-non-html
*.html`). Contract checks: Ajv 2020 with formats against each `/api/*`
200 schema in `/openapi.json`. Usage: Cloudflare GraphQL
`d1AnalyticsAdaptiveGroups`, `d1QueriesAdaptiveGroups` (ordered by
`sum_rowsRead_DESC`), `kvOperationsAdaptiveGroups` filtered to namespace
`da96de7daed84b69b32778058b374d5f`, and `workersInvocationsAdaptive`.
