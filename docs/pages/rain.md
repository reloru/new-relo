# `/rain` — rain totals

How much rain has fallen near Crosby, measured by the USGS weather station at
the Lake Houston dam (site 08072000, "Lk Houston nr Sheldon, TX", about 5
miles west of Crosby), every 15 minutes since 2024-10-30. The page leads with
the totals people ask for; how they are summed lives on `/methods#rain`, and
the page keeps only the limits a reader needs beside the numbers (provisional
data, one station 5 miles off, incomplete marks).

| | |
|---|---|
| **Handlers** | `loadRain(env)`, `rainHtml(d, lang)`, `rainMarkdown(d, lang)`, `rainLastmod(env)` — `src/features/rain.js` |
| **Route** | `PAGE_HANDLERS["/rain"]` (`src/router.js`) |
| **Spanish** | `/es/rain` |
| **Registry** | section `weather`, name "Rain Totals" / "Totales de lluvia", mobile-menu nav "Rain" / "Lluvia" |
| **Cache** | `public, max-age=900` |
| **Linked from** | `/weather` ("how much rain has fallen"), `/` forecast card, `/radar`, `/water` ("rain totals") |

## Content blocks (all summed from D1 at request time)

| Block | Snippet |
|---|---|
| Tab row (`weatherTabs()` in `src/chrome.js`), first in `<main>`: Weather, Hourly, Radar, Rain, UV, Alerts, with this page marked current. Not in the Markdown version | static |
| Rain totals: last 24 hours, last 7 days, the month so far, the year so far, each marked "(incomplete)" when short of readings; under them the last hour and the latest reading's time | `data-nosnippet` |
| The last 7 days: today and the six days before, one bar each, today "(so far)", a day with no readings "—" and "(no readings)" | `data-nosnippet` |
| Rain by year: total, rain days, days recorded / days in the year so far, incomplete days | quotable |
| Rain by month: total, rain days (≥ 0.01 in), wettest day, days recorded / days in month, incomplete days | quotable |
| Wettest days on record (top 10), with the heaviest 15 minutes | quotable |
| Day by day, the last 31 days | quotable |
| About these numbers: three short notes and a link to `/methods#rain` | quotable |

## Windows and completeness

- **Last hour, last 24 hours:** end at the latest reading, not the clock.
  The 24 hours are incomplete under 96 readings.
- **Last 7 days:** the latest reading's Central day and the six days before
  it, the same days `get_rainfall` lists as `recentDays` unless a whole day
  has no readings (the tool lists only days with readings).
- **Month and year so far:** from the 1st of the month or January 1 to the
  latest reading. The year is incomplete while the record starts inside it.
- **A year or month the record starts inside** is labelled by its span:
  "2024 (from Oct 30)", "October 2024 (from Oct 30)", "2026 (from Oct 31, so
  far)" when it is also the current year; in Spanish "2024 (desde el 30 de
  octubre)". Before 2026-11-30 the 2024 row read "2024 — 7.21 in" for 63 days
  of record, which reads as a drought year (audit DATA-3).
- **The day in progress:** expected to hold one reading per 15 minutes from
  Central midnight (`ctMidnight()`) to the latest reading. On track it reads
  "(so far)" and does not count as incomplete in the month, year or 31-day
  tables; short of that it is "(incomplete)". Before this, the current month
  always showed "(1 incomplete)" for today.

## Data

- **Source:** `api.waterdata.usgs.gov` collection `continuous`, parameter
  `00045`, the station's primary series `c6f1f52bc09c4f81b4a3f99122eff49c`
  ("Weather Station"). A second series that began 2026-07-13 is ignored.
  USGS publishes "decumulated" amounts: the rain in each 15-minute interval,
  provisional until reviewed. Fetched with the Worker's `USGS_API_KEY`.
- **Sensor errors:** an amount over 8 in for one 15-minute interval
  (`RAIN_MAX_15MIN`, which `/methods` interpolates) is dropped at fetch time,
  which marks its day incomplete. The provisional feed carries one such
  value, 1,310.7 in at 2026-05-27T20:30Z. Null and negative amounts are
  dropped too.
- **Stored raw:** D1 `rain_readings` (`migrations/0004_rain.sql`), one row per
  interval as published. Nothing is aggregated at write time.
- **Queries:** the last hour, the last 24 hours and today are read by instant
  range (`at > ? AND at <= ?`), which the primary key `(station, at)` serves.
  Today was `day = ?` until 2026-11-30, and D1's planner answered it by
  reading every row of the station (about 73,000 per request, 37.7 M rows a
  week across this and the two `GROUP BY day` scans; audit PERF-1). The two
  `GROUP BY day` scans, for the month table and the wettest days, are
  inherent to summing at request time. `test-rain` checks each window query's
  plan is bounded on `at`.
- **Day:** `rainDay()` (`src/record.js`) treats each amount as the 15 minutes
  ending at its time stamp, so the reading stamped midnight closes the day
  before. A Central day holds 96 readings, 92 on the spring-forward Sunday and
  100 on the fall-back Sunday (`expectedReadings()`, US rule since 2007).
- **Cron:** each tick re-reads the last 26 hours; at 10:00 UTC the last 35
  days, so USGS's revisions land. Record step "rain"; failure shows as
  `record.ok: false`.
- **Backfill:** `scripts/backfill-rain.mjs` (dry run by default, `--apply`)
  loaded the record from 2024-10-30, one request per calendar quarter, using
  the same fetcher and `rainDay()` as the cron.

D1 failure → 502 naming "the site's rain record".

## MCP

`get_rainfall` (`src/mcp/rain-tools.js`, built on `loadRain`, no arguments)
returns the last hour, the last 24 hours, the day so far and the most recent
seven days with readings, each with its reading count against the expected
count, a `complete` flag and a provisional-reading count, plus
`latestReading`. It reads `loadRain`'s `window` (unchanged by the page
redesign) and computes its own `complete` flags.

## Dates

The sitemap `<lastmod>` is the latest reading's time (`rainLastmod()`). No
`Last-Modified` header is sent (see `docs/ops/search.md`).

## Meta, CSP

Title "Crosby, TX Rain Totals" / "Totales de lluvia en Crosby, TX";
description is the registry `desc`; JSON-LD `JSONLD_SITE` only; no inline
script. The 7-day bars use inline `style="width:…"` (allowed by
`style-src 'unsafe-inline'`).

## Tested

`scripts/test-rain.mjs` ("Check rain record" in CI), from seeded readings with
hand-computed values: DST reading counts; the fetcher; the day boundary; the
four totals with their incomplete marks (24 hours complete, the 7 days, month
and year incomplete); the last hour and latest reading; the 7-day bars (today
"so far" at 27% of Nov 5, a day with no readings as "—"); the year, month,
wettest and 31-day rows; the day in progress counted complete when on track
and incomplete when a reading is missing; both languages, Markdown, sitemap
date, the links from `/weather` and `/water`; 502 on a D1 failure; the
`get_rainfall` tool over the same readings. `test-record` covers the cron
step.
