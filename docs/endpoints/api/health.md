# `GET /api/health`

Three facts, and nothing else.

| | |
|---|---|
| **Builder** | `healthReport(env)` (`src/api/health.js`) |
| **Loader** | reads the single `cron_status` KV key — no feed keys, no `load*()` helpers, no upstreams |
| **Cache** | `no-store` |
| **CORS** | `*` |
| **Conditional GET** | none — the report is generated per request |
| **Status codes** | `200`, always |

## What it answers

1. **Is the site live?** Reaching the response is the answer.
2. **When did each feed last TRY to fetch new data, and did it work?**
3. **When did the data being shown on the pages actually change?**

Anything else — is that fresh *enough*, is this feed important, does this
warrant paging someone — is the caller's judgment, made from these timestamps.
The endpoint reports facts and does not grade them.

## Shape

```json
{
  "site": "live",
  "checkedAt": "Friday, Aug 7, 2026, 1:22:05 PM CDT",
  "cronLastRun": "Friday, Aug 7, 2026, 1:15:04 PM CDT",
  "hoursSinceCronRun": 0.1,
  "note": "hoursSinceChange is when the content last changed, not whether it is current. A feed with nothing new to report (no active storms, no weekend pollen count) correctly sits still — judge it against how often that feed's data really changes, not against hoursSinceAttempt.",
  "feeds": {
    "weather": {
      "lastAttempt": "Friday, Aug 7, 2026, 1:15:02 PM CDT", "hoursSinceAttempt": 0.1,
      "ok": true,
      "dataChangedAt": "Friday, Aug 7, 2026, 1:15:02 PM CDT", "hoursSinceChange": 0.1
    },
    "water": {
      "lastAttempt": "Friday, Aug 7, 2026, 1:15:03 PM CDT", "hoursSinceAttempt": 0.1,
      "ok": false, "error": "NWPS 503",
      "dataChangedAt": "Friday, Aug 7, 2026, 12:45:01 PM CDT", "hoursSinceChange": 0.6
    },
    "pollen": {
      "lastAttempt": "Friday, Aug 7, 2026, 12:00:02 PM CDT", "hoursSinceAttempt": 1.4,
      "ok": true,
      "dataChangedAt": "Friday, Aug 7, 2026, 7:00:03 AM CDT", "hoursSinceChange": 6.4
    },
    "news": {
      "lastAttempt": null, "hoursSinceAttempt": null,
      "ok": null,
      "dataChangedAt": "Friday, Aug 7, 2026, 4:02:11 AM CDT", "hoursSinceChange": 9.3
    }
  }
}
```

### `record`

Alongside `feeds`, the body carries one more object once the cron has run with
the D1 database bound:

```json
"record": { "lastAttempt": "…", "hoursSinceAttempt": 0.1, "ok": true }
```

It reports whether the cron's last writes to the record (`docs/ops/record.md`)
succeeded, with an `error` string naming the tables that failed when they did
not. It is deliberately not a row in `feeds`: the record has no upstream and no
"data changed" time of its own, and a row there would say something `feeds`
exists to never say. With Workers Logs off this is the only place a failing
database shows.

### `push`

Present once the cron has counted the stored Web Push subscriptions (one KV
`list` a tick):

```json
"push": { "countedAt": "…", "subscriptions": 4, "max": 800 }
```

`/api/push/subscribe` refuses a new endpoint once `subscriptions` reaches
`max` (`docs/endpoints/api/push/subscribe.md`, 2026-12-01 audit SEC-5).

## Timestamps

Every stamp is **US Central, 12-hour, with the weekday, seconds, and the zone**:

```
Friday, Aug 7, 2026, 11:20:35 AM CDT     (daylight saving)
Friday, Jan 9, 2026, 2:30:05 PM CST      (standard time)
```

This is a page a person opens to decide whether something looks stuck, and a UTC
ISO string is the wrong thing to hand them for that.

The `CDT`/`CST` suffix is not decoration — it is resolved from the instant, so a
January stamp and an August stamp are not silently an hour apart in the reader's
head.

Seconds are included because the cron writes its feeds sequentially inside one
tick: without them a whole tick collapses into the same repeated stamp and the
ordering is lost.

**Not ISO 8601, so not machine-parseable as a date.** Deliberate — this endpoint
is read by people. `cron_status` still stores exact ISO instants internally; the
formatting happens on the way out, so the change detection keeps comparing
precise moments.

`null` means *no record*, and stays `null` — never a rendered date. Formatting a
missing stamp would print `Wednesday, Dec 31, 1969`, which reads as data.

## Elapsed hours

Every stamp is paired with an `hoursSince*` number, to one decimal. It exists so
"how long has this been frozen" — the question the stamps are for — needs no
arithmetic across AM/PM, and so a monitor can threshold on it without parsing a
human date. That is the machine-readable half the format change gave up.

**The pair is the signal.** A feed refreshing minutes ago while its content is
hours old is the frozen-feed signature:

```
"hoursSinceAttempt": 0.1,     ← refreshing fine
"hoursSinceChange": 6.4       ← content has not moved since 7 AM
```

There is no single threshold, which is why the endpoint reports the number and
declines to grade it. Judge it per feed: hours for `weather`/`air`/`water`/`traffic`, a day for `uv`,
a day for `pollen`, longer for `calendar` and a quiet `tropics` basin. `news`
legitimately goes quiet in a small town.

**A large `hoursSinceChange` does not by itself mean the data is out of date.**
The fingerprint tracks whether the *content* moved, so it sits still whenever
the upstream has nothing new to say — and that is usually the correct answer,
not a fault. A quiet basin returns `"storms": []` on every fetch, which hashes
identically forever; HHD publishes pollen on weekday mornings, so Friday's count
is still current all weekend and reads as ~72h by Monday. In both cases the site
is showing the right thing.

What distinguishes a fault is not the size of the number but whether the
upstream *should* have moved. So compare `hoursSinceChange` against how often
that feed's data genuinely changes, never against `hoursSinceAttempt` — a feed
can refresh every 15 minutes for days and be perfectly healthy. `/pollen` was a
real failure because HHD *was* publishing new counts, on weekdays, and we had
stopped seeing them.

Hours are used throughout, even when that means `121.4`, so one unit stays
comparable across feeds whose cadences differ by two orders of magnitude.
Computed from the exact stored instant rather than the rendered stamp, so the
formatting costs no precision — and `null` when there is no record, never `0`,
which would read as "just now".

| Field | Notes |
|---|---|
| `site` | always `"live"` |
| `checkedAt` | when this report was generated |
| `cronLastRun` | when the refresh loop last completed a tick. `null` until the first tick after a deploy. |
| `hoursSinceCronRun` | elapsed hours since that tick. The cron runs every 15 min, so **well past 0.25 means the refresh loop itself has stopped** — a failure no per-feed field would show, since they would all sit still together. |
| `note` | fixed guidance on reading `hoursSinceChange` — **not a status field**, its value never varies. Sits directly above `feeds` as a legend for them. |
| `feeds.<name>.lastAttempt` | when this feed last **tried** to fetch |
| `feeds.<name>.hoursSinceAttempt` | elapsed hours since that attempt |
| `feeds.<name>.ok` | whether that attempt succeeded — `null` when none has been recorded |
| `feeds.<name>.error` | present **only** when the last attempt failed |
| `feeds.<name>.dataChangedAt` | when the cached content itself last **changed** |
| `feeds.<name>.hoursSinceChange` | elapsed hours since that change. **Read against `hoursSinceAttempt`** — see below. |
| `error` | top level, present only when the refresh record could not be read at all (e.g. the KV binding is missing). Still a `200`. |

## `lastAttempt` is an attempt, not a tick

Three feeds are throttled — `calendar` ~3h, `tropics` ~1h all year, `pollen` skipped on
Sat/Sun and otherwise attempted only once the cached count is no longer
today's — so most cron ticks skip them. A skipped tick is **not** an attempt:
it records nothing, and `recordCronRun()` carries the previous attempt
forward. "The last time it tried" would be worthless if a tick that did
nothing reset it.

`news` reports `lastAttempt: null, ok: null` permanently. Google News blocks
Worker IPs, so that key is written out-of-band by a Claude routine; nothing in
the Worker ever attempts that fetch, and reporting a fabricated attempt would be
worse than reporting none. Its **content** is still tracked — see below.

## `air` and `uv` are rows carved out of `weather`

Air quality (AirNow, falling back to Open-Meteo) and the EPA UV index have no
KV key of their own: `fetchWeather()` fetches them alongside the forecast and
stores them as `weather.aqi` and `weather.uv`. Each of those fetches is
failure-tolerant — it logs and returns `null` rather than failing the weather
refresh — so before 2026-11-10 a dead or frozen AQI or UV feed was invisible:
`weather` kept reporting `ok: true`, and its `dataChangedAt` kept moving
because the hourly forecast changes every tick.

`uv` also reports `ok: false` while EPA's hourly product is down and the site
is serving a fallback: uvindexapi.com's hourly forecast ("EPA's hourly UV
product is unavailable … showing uvindexapi.com's hourly forecast instead"),
or, when that fails too, EPA's **daily** peak ("… showing EPA's daily peak
forecast only"), or OpenUV.io's forecast when EPA's daily peak is not for
today ("… showing OpenUV.io's hourly forecast instead"). The pages have UV
numbers in each state; the row says the primary product does not.

Except before 4 AM Central: EPA's hourly product answers 404 every night from
about midnight until the new forecast day posts, around 3:15 AM (observed
nightly from 2026-11-10 to 2026-11-17, issue #285). A 404 in that window is
the product's schedule, so `uvNightlyGap()` keeps the row `ok: true` while the
page shows the daily peak. A 404 at any other hour, or any other error, still
reports `ok: false`.

So each gets its own row, defined in `FEEDS` with `part: "aqi"` / `part: "uv"`:

- **`ok`** is set by the cron from the fresh fetch: `false`, with an `error`,
  when the value came back `null`. UV is judged *before* the evening carry-over
  (`carryUvToday`) fills in today's earlier rows, so a failed fetch cannot pass
  as a success on the strength of yesterday's data. A failure of the whole
  weather refresh fails both rows too, with the same error.
- **`dataChangedAt`** fingerprints only that field, not the whole entry, so it
  moves only when the AQI or UV content moves. The stamp is still the weather
  entry's `updated`, since that is when the changed content landed.
- All three rows share one KV read per tick.

## `dataChangedAt` is the one that catches real failures

`lastAttempt` and `dataChangedAt` answer different questions, and the gap
between them is where this site's actual failure mode lives.

`/pollen` served the same count for three business days in Aug 2026 while HHD
published new ones (root cause: our URL matchers had stopped recognizing HHD's
slugs — fixed in #158). Every refresh succeeded. Every write succeeded. The KV
entry's `updated` stamp advanced every two hours the whole time. **Anything that
judges a feed by when it was last written calls that healthy** — and the
previous version of this endpoint did exactly that, reporting `fresh` / `ok`
throughout. The owner noticed, not the monitoring.

So the cron fingerprints each cached entry every tick (FNV-1a over the JSON with
the entry's own `updated` write-stamp removed) and stamps `changedAt` only when
the fingerprint moves. A successful refresh that re-stores identical content
leaves `dataChangedAt` alone. That closes issue #156 generically — for every
feed at once, rather than as a per-feed content-stamp check.

Three details worth knowing:

- **The stamp is the content's own `updated`, not the tick time.** When a change
  is detected, `changedAt` is taken from the entry that carries it, so an
  out-of-band write is stamped when it landed, not when the cron noticed.
- **`news` is covered too.** The fingerprint is taken from whatever is in KV,
  regardless of who put it there — which is the only signal that a stalled news
  routine produces at all. Detection is up to one tick (15 min) late.
- **The first record after a deploy seeds from the entry's `updated`.** There is
  no prior fingerprint to compare against, so the initial value is the best
  available approximation and becomes exact from the next change onward.

A feed whose payload embeds an upstream timestamp that moves on every fetch will
show a change on every fetch. That is still meaningfully better than "when we
last wrote the key", which is unconditionally now.

## Always 200

The previous version answered `503` whenever a critical feed was stale or
malformed, which made it useless as a liveness check and required a documented
warning not to point a monitor at it. It no longer grades anything, so there is
no verdict to encode in a status code: **`200` whenever the Worker is
answering**, including when the KV binding is missing (reported as `error`) and
when the reporter itself throws (caught in the route, same shape).

This makes it a valid liveness probe again. `/robots.txt` is still the cheaper
one if liveness is *all* you want — no KV read at all.

## Cost

One KV read per request (down from nine), and never an upstream fetch — so
polling this cannot turn a monitor's interval into an upstream request rate.

## The `cron_status` key

Written by `recordCronRun()` at the end of every tick, read only here:

```json
{ "at": "<tick>", "feeds": { "<name>": { "at": "…", "ok": true, "error": "…", "changedAt": "…", "hash": "1f3a9c02" } } }
```

Stored as exact **ISO instants**, unlike the response — the change detection
compares moments, and the Central formatting is applied on the way out. `hash`
is internal bookkeeping (the fingerprint the next tick compares against) and is
not exposed in the response. Deleting the key is harmless: every field
reports `null` until the next tick rewrites it, and the change stamps re-seed.
Never hand-edit it; a fabricated `ok: true` would mask a genuinely failing
upstream.

## Backward compatibility

**Deliberately broken.** The old top-level `{status, updated}` pair is gone,
along with `worker`, `summary`, and the per-feed `kv` / `freshness` /
`thresholds` / `shape` / `lastRefresh` / `data` fields. Nothing outside this repo
is known to consume them, and keeping a grading vocabulary the endpoint no
longer computes would be worse than removing it.

## Tested

`scripts/test-health.mjs` drives the real recorder, the real writer and the real
reporter against a stubbed KV: the live/no-binding paths, a successful and a
failed attempt, a throttled tick carrying its previous attempt forward, `news`
tracking content without ever recording an attempt, a corrupt entry leaving the
last change stamp alone — and, centrally, **a successful refresh that re-stores
identical content must not move `dataChangedAt`**. It also pins the timestamp
format in both halves of the year, so the CST/CDT switch cannot silently
regress, and that a missing stamp stays `null`. Movement is asserted against the
stored ISO record rather than the rendered string, since consecutive ticks in a
test land inside the same second. It also pins the timestamp
format in both halves of the year, so the CST/CDT switch cannot silently
regress, and that a missing stamp stays `null`. It also walks a real report
against the published `/openapi.json` schema, so the spec cannot drift from what
is emitted. Runs in CI inside the required `Syntax check` job.
