# Full site audit fixes — 2026-12-01

What was done with each finding of the 2026-11-30 full site audit
(`docs/audit/2026-11-30-full-site-audit.md`), how each fix was tested and
checked on the live site, what was found along the way, and what is still
open. The work ran on 2026-11-30 from about 13:35 to 14:45 UTC, in one
session, from the owner's request to "check the most recent audit and apply
the fixes".

## Outcome

All 31 findings (9 medium, 22 low) are fixed, merged and deployed, in four
pull requests and six Cloudflare zone changes. `/verify-site` passed after
each of the four deploys. Every new or extended check was mutation-tested:
44 deliberate breakages of the committed code (7 in #335, 25 in #336, 10
in #337, 2 in #338), each caught, each restored
with `git checkout`.

| PR | Merged (UTC) | Commit | Findings | Deploy run |
|---|---|---|---|---|
| #335 | 2026-11-30 13:45 | `1b1e4b8` | DATA-1, and the audit file itself | 46431716880 |
| #336 | 2026-11-30 14:19 | `bb36067` | LIVE-1–3, SEO-1–3, DATA-3, PERF-1, API-1–3, UI-1–7, SEC-4, DOC-1, and the docs for SEC-1, SEC-2, DOC-2 | 46437639389 |
| #337 | 2026-11-30 14:29 | `37cf8c7` | SEC-3, CI-1–5, DATA-2, and PR #311 folded in | 46439542423 |
| #338 | 2026-11-30 14:35 | `66d419d` | A DATA-2 duplicate the live check still showed | 46440757948 |

DATA-1 shipped alone first because the sentence it fixes would become false
at midnight Central. The rest followed `CLAUDE.md`'s rule that an audit's
non-critical findings share at most two PRs, each verified live before the
next. #338 is a follow-up fix to #337, not a third batch.

## Zone changes

The audit listed these as owner decisions (its "Proposed PR batches", item
0). The owner's request was to apply the fixes, so they were made through the
zone API with `CLOUDFLARE_ZONE_API_TOKEN`, and the owner was asked in the
session to confirm. **That question is unanswered as of this file.** Each
change can be reversed with the same call.

| Setting | Before | After | Changed (UTC) | Finding |
|---|---|---|---|---|
| `nel` (Network Error Logging) | on (Cloudflare default) | off | 2026-11-30 13:42 | SEC-1 |
| `email_obfuscation` | on (default) | off | 13:42 | SEC-2 |
| `automatic_https_rewrites` | on (default) | off | 13:42 | SEC-2 |
| `replace_insecure_js` | on (default) | off | 13:42 | SEC-2 |
| `speed_brain` | on | off | 13:42 | DOC-2 |
| Rate-limit rule expression | `/mcp` | `/mcp` and `/api/push/subscribe` (ruleset version 4) | 14:08 | SEC-4 |

Checked live afterwards: no `nel`, `report-to` or `speculation-rules` header
on `/`, `/weather`, `/api/health`, `/es/contact` or `/alerts.xml`; `/contact`
byte-identical for an iPhone Safari User-Agent and the bot (16,078 bytes, no
`cdn-cgi` or `email-protection`); `POST /mcp` still 200 after the rule change.
`docs/ops/cloudflare-zone.md` records all six.

Because NEL is off, `/privacy`'s statement that Cloudflare adds nothing to
the browser is true again, so the page needed no disclosure (the audit's
other option).

## Each finding

| ID | What changed | Test | Live check |
|---|---|---|---|
| DATA-1 | Tropical outlook refreshed about hourly all year (`tropicsDue()`), not daily Dec–May. `/tropics`, its Markdown and `get_tropical_outlook` print when NHC published the outlook, and Dec 1–May 14 add that NHC then issues only special outlooks. MCP text no longer says "all clear" | new `test-tropics.mjs`, including the real cron at fixed clocks | publish time on both languages, Markdown and MCP; health shows tropics `ok` |
| SEC-3 | Deploy job runs `npm ci`, then wrangler-action with `wranglerVersion: "4.169.0"` (the lockfile's). Every Action in every workflow pinned to a commit SHA with its tag as a comment | new `check-ci-pins.mjs` in the required job | deploy log: `npm ci`, then "Using Wrangler 4.169.0", no install by the action |
| SEC-1 | NEL turned off at the zone; zone doc updated | — | headers gone |
| UI-2 | Text fades (`opacity` on status lines, notes, units) removed. The mobile menu's group labels, white at 0.5 on navy (4.05:1), raised to 0.65 (5.7:1) | `test-contrast` lists every `opacity` and `rgba()` text colour and fails an unlisted one | only the navy nav links (measured AA), the menu glyph and a disabled button still fade |
| UI-3 | English on Spanish pages marked `lang="en"`: NWS forecast prose and alerts, headlines, untranslated school titles, MCP tool descriptions (`inEnglish()`, `eventTitleHtml()`) | `test-display` | 15 marked passages on `/es/weather` |
| UI-4 | Every sideways-scrolling box is focusable, a named region, with a focus ring (`scrollBox()`) | `test-display`; `test-layout` fails a box that scrolls at 320 px without focus | `/weather` hourly strip carries the attributes |
| UI-1 | Desktop nav links 16 px apart, not 4 (`::details-content` gets `display:contents` above 920 px) | `test-wording` (rule text), `test-layout` (measured) | 16 px on every pair, `/` and `/es`, in Chromium |
| SEO-2 | Calendar `Event` markup only for timed entries with a venue, at the venue the feed gives; nothing defaults to Crosby | `test-calendar-keys`, with the Cleveland away game | 7 Events, none with `addressLocality: "Crosby"` |
| DATA-2 | News routine keeps one item per story and prefers the first-hand outlet over a rewrite site; `gunfire`, `gunshot`, `shots fired` are crime words | `test-fetch-news`, with the live headlines | 13 items, garage fire once (ABC13), bus routes once (Baytown Sun), the gunfire story an incident |
| CI-1 | New non-required "Browser tests" job: Playwright 1.63.0, then `test-layout`, `test-sw-offline`, `test-sw-revalidate` | the job itself | green on #337 (after the fix under "Found while fixing") and #338 |
| CI-2 | `.gitignore` adds `.env*` | — | — |
| CI-3 | wrangler 4.156.0 → 4.169.0 | dry-run build | deployed with it |
| CI-4 | Pollen watch moved to 17:23 UTC; both scheduled workflows say runs can be hours late | — | not yet run on the new schedule |
| CI-5 | Pollen watch's last step reads values through `env:`; `servedCountDate()` passes only `YYYY-MM-DD` | `test-pollen-parse` | — |
| LIVE-1 | Every GET-only route answers other methods with 405 and an `Allow` header (`READ_ONLY_PATHS`); `/api/*` keeps OPTIONS | `test-routes` | 405 on 15 routes; OPTIONS `/api/weather` 204; `POST /mcp` 200; `POST /es/mcp` and `POST /nope` 404 |
| LIVE-2 | A browser's 404 is a page with the header and links home and to the sitemap, in the address's language, `noindex`; others keep the 9-byte text | `test-routes` | `/es/nope` shows "Página no encontrada"; plain curl gets `Not found` |
| LIVE-3 | `security.txt` `Expires` fixed at 2027-10-01, plus a `Policy:` line; `check-renewals.mjs` warns from 30 days before, in a non-required job | `test-routes` (exact body), `check-renewals` | body matches |
| SEO-1 | Gauge and Spanish burn-ban titles 70 characters or under (longest had been 114) | `test-routes` caps every title at 70 | `/es/water/east-fork-new-caney` title 63 characters |
| SEO-3 | `og:locale` and `og:locale:alternate` on every page | `test-icons` | `es_MX` with `en_US` alternate on `/es/weather` |
| DATA-3 | `/rain` labels a partly covered year or month by its span | `test-rain` | "2024 (from Oct 30)" |
| DOC-2 | Speed Brain turned off; zone doc corrected (it never prefetched: Cloudflare refuses prefetches of Worker requests) | — | header gone |
| API-1 | MCP `instructions` name every tool's subject | `test-mcp-server`, one phrase per tool | instructions name the burn ban |
| API-2 | Both RSS feeds carry `atom:link rel="self"`; news `guid` stays on the Google link after the switch to publisher links | `test-display` | self link present; `guid isPermaLink="false"` on Google ids |
| API-3 | `/api/*` ETags are a SHA-1 of the body | `test-freshness` | `/api/weather` answers 304 to its own ETag |
| UI-5 | No sideways scroll at 320 px on `/weather` (facts grid) and `/developers` (badge snippet wraps) | `test-layout` | both 320 wide |
| UI-6 | Decorative hourly icons `alt=""`, hidden pollen header label, unique `/methods` link-row names, home hero a `div`, 12 px secondary text | `test-display` | — |
| UI-7 | A forecast period's rain chance rounded to the nearest 10, as NWS's text says it; the API keeps the raw value | `test-display` | Wednesday Night: API 17, page 20% |
| SEC-2 | Three HTML rewriters turned off at the zone; zone doc updated | — | `/contact` byte-identical for a browser and the bot |
| SEC-4 | Push: `fcm.googleapis.com` only, endpoints at most 2,048 characters, `{endpoint, added}` stored, the cron pages through every subscription, subscribe rate-limited; `/privacy` updated in both languages | new `test-push.mjs` | a storage-bucket endpoint refused with 400 |
| PERF-1 | `/rain` reads today by instant range, which the primary key serves | `test-rain` checks the query plan | production D1: 30 rows read for today, against 73,001 for the old query |
| DOC-1 | Burn-ban cadence corrected in `README.md` and `docs/pages/burnban.md` | — | — |

## Found while fixing

Not in the audit, found and fixed in the same PRs:

- **The mobile menu's section labels** were white at 0.5
  on navy, 4.05:1. The audit's axe run had the menu closed. Fixed under UI-2.
- **`/es/burn-ban` scrolled sideways at 320 px in DejaVu Sans.** The first
  run of the new browser job on GitHub's runner caught it: the checklist links
  were `nowrap`, and "Reglas de quemas al aire libre de Texas" does not fit
  in a wider font. The session's Chromium falls back to Inter, where it did.
  The links now wrap, and `test-layout` lays out every page in both fonts.
- **PR #311's second commit** added the RSS `guid` test and doc line but not
  the code. The code was added in #337.
- **The garage fire was still listed twice** after #337. Live, ABC13's
  headline ends ", SkyEye13 shows", diluting the overlap to 4 of 9; the
  audit's copy, and so the test, lacked the suffix. #338 accepts three shared
  words at 40%, checked against all 15 live items so that only the Hoodline
  copy merges.
- **Two CodeQL alerts in new tests**, fixed before merge: a URL matched by
  substring in `test-tropics`, and a two-step entity decode in `test-routes`.

## Choices made

Where the audit offered options or a fix needed a judgement:

- **DATA-1:** hourly all year rather than a corrected seasonal throttle. One
  rule, no season boundary to get wrong, and off-season special outlooks are
  read within the hour.
- **SEC-1:** NEL off rather than disclosed on `/privacy`, matching the site's
  posture of adding nothing to the visitor's browser.
- **SEO-1:** titles shortened, not re-cased. The audit suggested sentence
  case, but #330 had just set Title Case titles that lead with the place.
- **SEO-2:** pages still list every calendar entry; only the structured data
  is limited to real events.
- **LIVE-3:** the renewal check is a separate, non-required job, so an
  expiring date cannot block an unrelated merge.
- **CI-3:** wrangler 4.169.0, not the day-old 4.169.1; 4.169.0 is what the
  floating deploy had already run on 2026-11-29. Dependabot will offer the next.
- **CI-1:** Playwright pinned to 1.63.0, the version these tests were run
  with in a session; the job holds no secrets and is not required.
- **PERF-1:** no `PRAGMA optimize` migration. Migrations are additive only, and
  the query change alone fixes the read.
- **UI-4:** `/mcp`'s one-line `<pre>` and `/hourly`'s day cards were left as
  they are: neither scrolls at 320 px, and `test-layout` will fail if one
  starts to.
- **#311:** folded into #337 and closed with a comment, because this session
  could not push to its branch and it edited the same file as DATA-2.

## Still open

- **The owner's answer on the zone changes.** Asked 2026-11-30; until then
  they stand as made.
- **Off-season tropics sentence.** It appears from Dec 1, Central time (06:00
  UTC). The fixed-clock test covers it; it had not been seen live when this
  file was written.
- **The news routine's first run on the new script** is 2026-12-01 10:58
  UTC. The routine runs `node scripts/fetch-news.mjs` in a fresh session from
  `main`; the GitHub Actions fallback, run by hand on 2026-11-30, wrote the
  current snapshot with the same code.
- **The audit's question for the owner** about Cedar Bayou's Harvey row
  (NOAA 45,125 cfs beside USGS 10,600 cfs) is a content decision and was not
  acted on.
- **The audit's "Not checked" list** (Safari and WebKit, secret-scanning
  alerts, an active alert and Web Push end to end, the admin views) is
  unchanged.
