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

## Re-run commands

_Collected at the end._
