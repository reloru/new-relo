# News pipeline (runs OUTSIDE the Worker)

Current expected state of the out-of-band news pipeline that feeds the
`news` KV key. Overwritten in place — no history; see `docs/README.md`.

## Why it runs out-of-band

Google News RSS is the only source with real Crosby coverage, but it
hard-blocks Cloudflare Worker datacenter IPs (503). Bing News RSS + outlet
feeds ARE reachable from the Worker but are too sparse. So news is fetched
out-of-band: `scripts/fetch-news.mjs` runs on a **Claude routine** (whose
environment is NOT IP-blocked), queries Google News for Crosby + nearby
towns, filters, and writes the result straight to the WEATHER KV `news`
key via the Cloudflare KV API. The Worker only renders that key
(`loadNews()` is read-only).

## Fetching from Google News

The five queries run one after another, 1.5 s apart, not all at once. Google
answers some requests with HTTP 429 and an "automated queries" page, at random,
even when they are spaced out (measured 2026-11-16 from a session container: 3
of 10 requests 2 s apart refused). `fetchFeed()` retries a 429, a 5xx, a
network error or a 200 that isn't RSS up to 4 tries, waiting 5, 10 then 20 s
plus up to 5 s of jitter; other 4xx aren't retried. Each query's result is
printed (`query 2/5: ok (200, 2 tries)`).

`feedGate()`: the run writes KV **only when every query answered**. If any
query still fails after its retries, the run exits 1 without writing and names
the failed queries, so the last good snapshot stays. Before this, a refused
query read as "no news" and a run that lost two queries replaced a 10-item
snapshot with the other three queries' 5 items (2026-11-16). The cost: while
Google keeps refusing one query, no run updates `/news` until one gets
everything. `node scripts/test-fetch-news.mjs` pins this offline (CI: "Check
news fetch retry").

## Publisher links (#294)

Google gives each item a redirect link (`news.google.com/rss/articles/<id>`,
the newer `AU_yqL…` id format, not decodable offline). A reader's tap on one
went through Google from the reader's own IP and often met the "sorry" page
(2026-11-16, iPhone Safari: about three taps in four). So the routine resolves
each chosen item to the publisher's URL, the way Google's own article page
does: GET `news.google.com/rss/articles/<id>?hl=en-US&gl=US&ceid=US:en` for
its `data-n-a-sg` (signature) and `data-n-a-ts` (timestamp), then POST them to
`news.google.com/_/DotsSplashUi/data/batchexecute` (`garturlreq`), whose
answer (`garturlres`) carries the URL. `resolveGoogleLink()` retries a refusal
twice with backoff. A URL on a Google host is refused, and any failure keeps
the Google link, so a lookup never blocks a news update.

Each item stores `link` (the publisher's, or Google's on failure) and `gnLink`
(Google's). The next run reuses a link already resolved in the stored snapshot
by `gnLink`, so an item costs two Google requests once. The editorial blocklist
still works both ways: the routine drops items blocked under their Google link
before resolving, and the Worker drops items blocked under their publisher
link at render. Verified from a session container on 2026-11-17: 9 of 9 items
resolved in a dry run. Tested offline by `scripts/test-fetch-news.mjs` against
a real article-page tag and answer (`scripts/fixtures/google-news/`).

## Filtering logic

The script holds all the filtering logic (plus the Workers AI layer below):
- relevance gate `areaTier`: core Crosby incl. Barrett Station vs. nearby
  towns w/ TX context
- `REJECT` for famous "Crosby" people / other-state Crosbys
- `GEO_REJECT` (word-boundary matched, so "uk" can't fire on
  "truck"/"Duke") for other-place Crosbys that otherwise rank straight in
  — Crosby in Merseyside/Liverpool/Sefton, England (UK); the Crosby
  district of Scunthorpe, Lincolnshire (UK); Crosby High
  School in **Waterbury, CT** (matches the `crosby high` relevance token);
  and **Crosbyton, TX**
- real-estate + obituary drops
- `BLOTTER_RE` drops police-blotter / report-index boilerplate ("For
  Reports Between <date> & <date>" digests, "police blotter" roundups —
  index pages, not stories)
- `AFTERMATH` drops grief/aftermath follow-ups (vigil / "family mourns"
  rewrites) so one death doesn't spawn a string of them
- `CRIME_WORDS`/`CRIME_STEMS` for down-ranking (word-boundary matched, so
  e.g. "dead" doesn't tag "deadline")
- 45-day freshness
- `stalePastEvent()` drops "upcoming event" announcements whose date has
  passed (only when an explicit month-name date parses AND
  `pubDate < eventDate < now` AND an event/scheduling cue is present — so
  crime reports citing a past date, next-year announcements,
  retrospectives, and policy stories that merely mention a date are all
  spared)
- the headline without the outlet's name or a section label
  (`headlineOf(title, source)`): Google's trailing " - <source>" when it is
  the item's source (else the last " - X" with no hyphen in X, as before),
  then any trailing " - <source>" or " | <source>" and a trailing "| Local",
  "| News" or "| Local News". Until 2026-12-01 only the last hyphen-free
  " - X" went, so "Star-Courier News" stayed on its headline and Baytown
  Sun's "| Local" was printed (audit DATA-4). A bar inside a headline ("'He
  was just a child' | Family of ...") stays. `test-fetch-news` pins it with
  the live titles.
- one item per story (`dedupeStories()`): two headlines are one story when
  their signatures' Jaccard is over 0.35, or, published within three days of
  each other, they share at least two story words making up half of the
  shorter headline's, or at least three making up 40% (overlap coefficient).
  A rewrite site's longer headline dilutes Jaccard below the cut: ABC13's and
  Hoodline's garage-fire headlines score 0.29, and live, with ABC13's
  ", SkyEye13 shows", overlap 4 of 9. Checked against the 15 items of the
  News fallback's dry run on 2026-11-30: only the Hoodline copy merges, and
  the two bond stories a day apart (a proposal questioned, a bond sought)
  stay two. Of one story, the first in feed order is
  kept unless a later copy is from a first-hand outlet (`FIRST_HAND`: KHOU,
  ABC13, Click2Houston/KPRC, Houston Chronicle, Baytown Sun, Community Impact,
  FOX 26) and the kept one is not. Added 2026-11-30 (audit DATA-2), when one
  snapshot listed five stories as eight. `gunfire`, `gunshot` and
  `shots fired` became crime words then too: KHOU's road-rage headline had
  been filed as community news above the bond election.

Incidents are capped at `MAX_INCIDENTS` (3) AND limited to one per (tier,
crime "family") — `crimeFamily()`: violence > vehicle > hazard > other; tier:
core Crosby vs nearby town — so the page shows a few DISTINCT events and one
case's many reworded headlines collapse to a single slot. Core incidents sort
before nearby ones, so a nearby-town incident takes a slot only if one is free.
`/news` leans community, not crime-blotter. Tone knobs: `MAX_INCIDENTS`, the
`crimeFamily()` buckets, and the `CRIME_WORDS`/`CRIME_STEMS`/`AFTERMATH` lists.

## Workers AI layer (`scripts/news-ai.mjs`)

Two **preview** models, called over REST with the routine's existing
`CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` (the same value as the deploy
token; confirmed to have Workers AI access from a session — **not yet confirmed
inside the routine's own environment**, see Failure behaviour). Cost is about
$0.0001 per headline (~560 input tokens at $0.24/M), roughly a cent per run;
output tokens are free.

- **`@cf/cloudflare/clef`** answers three yes/no questions per headline —
  `crosby_tx` (about Crosby, TX, not the other Crosbys), `nearby_tx` (about
  Huffman/Highlands/Baytown/Atascocita/Channelview/Kingwood/Dayton), `is_story`
  (a single story, not an index/gallery/schedule/listing/obituary page) — and
  returns a probability for each. `aiDecision()` applies `THRESH`:

  | Item | Kept when |
  |---|---|
  | regex-accepted (`core`/`near`) | `is_story >= 0.5` (veto index pages) |
  | `core` | also `crosby_tx >= 0.5` (vetoes e.g. St. Louis "Barrett Station Road") |
  | `near` | also `max(nearby_tx, crosby_tx) >= 0.5` |
  | `near` **incident** | also `nearby_tx >= 0.95` and `is_story >= 0.8` |
  | `maybeCore` / `maybeNear` (**rescue**) | `is_story >= 0.8` and `crosby_tx >= 0.8` / `nearby_tx >= 0.9`; a rescued incident in a nearby town also needs `nearby_tx >= 0.95` |

  `maybeCore`/`maybeNear` (`areaCandidate()` in `fetch-news.mjs`) are headlines
  that name Crosby or a nearby town and pass every hard reject but carry no Texas
  context in the text. The hard rejects (`REJECT`, `GEO_REJECT`, `SOFT_DROP`,
  `BLOTTER_RE`, `AFTERMATH`, listings) run first and **no model overrides them**.
  Veto is deliberately more lenient than rescue: the model may remove what the
  regex let in at 0.5, but may add only at 0.8-0.95.
- **`@cf/cloudflare/clairic`** reads the date a headline's announced event takes
  place (`reference_date` = the item's publish date), so numeric dates ("5/12"),
  weekdays ("this Saturday") and relative dates ("next Tuesday") are understood.
  `staleEventIndexes()` drops an item only if the date is confident
  (`confidence >= 0.9`, `p_null <= 0.1`) AND `pubTs < eventTs < now` AND the
  headline has an event/scheduling cue (`hasEventCue`) — the same three
  safeguards as `stalePastEvent()`, which still runs first.

The AI pass runs after the freshness/regex-stale gates and **before** de-dup, so a
vetoed index page cannot suppress a real story through the de-dup.

**Failure behaviour.** Any HTTP error, timeout (20 s), retry-exhausted 429/5xx or
malformed answer yields "no verdict" for that headline, and the regex result
stands — except that nothing is rescued and nearby-town incidents are dropped
without a verdict. The run never aborts or writes a partial snapshot because of
the models. If the routine's token lacks Workers AI access, every headline gets
"no verdict" and the page degrades to the pre-AI behaviour (plus the 3-slot
incident cap); the run prints `with no verdict` in its summary line.
`NEWS_AI=0` disables the layer (use it for a before/after diff with `DRY_RUN=1`).
`node scripts/test-news-ai.mjs` pins all of this offline (CI: "Check news AI layer").

**Measured when written (2026-11-06), 77 live headlines + 18 synthetic:** the 11
synthetic leaks (Merseyside, Scunthorpe, Crosbyton, Crosby MN/ND, Waterbury CT,
Sidney/Maxx/David Crosby, Crosby County) all scored `crosby_tx <= 0.08`; real
Crosby stories scored `>= 0.77`; index/gallery/obituary pages scored `is_story
<= 0.28`. Not measured: accuracy against hand-labelled ground truth, and clef
vs clef-omni are NOT interchangeable (they disagreed on 17 of 77 headlines at
0.5; clef-omni is looser), so keep `clef`.

## Running it

Run manually: `CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node
scripts/fetch-news.mjs` (add `DRY_RUN=1` to print the would-be payload
without writing KV — handy for testing the filters against live Google
News). The routine just needs Bash (to run node) — NOT git write. If the
routine stops, items age out at 45 days and `/news` shows an honest "no
recent news" (never errors). If any Google query still fails after its
retries, the run aborts WITHOUT writing, so a transient block can't wipe or
shrink the last good snapshot.

## Fallback when the routine does not run

`.github/workflows/news-fallback.yml` runs `scripts/fetch-news.mjs` from a
GitHub-hosted runner, scheduled for 09:17, 15:17 and 21:17 UTC. GitHub runs
scheduled workflows late under load and can drop a run: from 2026-11-26 to
11-29 these ran eight times in four days, 3 to 6 hours late, one slot a day
never (audit CI-4). Each run first reads the
`news` KV key and exits if `updated` is under 20 hours old, so on a normal day
it only checks. It covers the routine missing a run (5-hour or weekly Claude
usage limit, outage) and uses no Claude usage. Verified 2026-11-19: Google
News answered all five queries from a runner (DRY_RUN produced 8 items).
Manual run: Actions > News fallback > Run workflow (`force` skips the age
check, `dry_run` skips the KV write). If Google starts refusing runner IPs the
run fails visibly and the last snapshot stays.

## Firing on demand

No laptop needed: the routine has an **API trigger**, so a `POST` to its
fire endpoint starts a run immediately (handy to apply a filter change now
instead of waiting for the daily schedule). The per-routine token + URL
live in the cloud-environment env vars `ROUTINE_FIRE_TOKEN` (secret,
`sk-ant-oat01-…`) and `ROUTINE_FIRE_URL`
(`https://api.anthropic.com/v1/claude_code/routines/trig_<id>/fire`). The
request MUST send `Authorization: Bearer $ROUTINE_FIRE_TOKEN` (NOT
`x-api-key`) AND `anthropic-beta: experimental-cc-routine-2026-04-01`
(omitting the beta header 400s):

```
curl -X POST "$ROUTINE_FIRE_URL" \
  -H "Authorization: Bearer $ROUTINE_FIRE_TOKEN" \
  -H "anthropic-version: 2023-06-01" \
  -H "anthropic-beta: experimental-cc-routine-2026-04-01" \
  -H "Content-Type: application/json" -d '{"text":"manual news refresh"}'
```

It returns a `claude_code_session_url` and the run rewrites the `news` KV
key a few minutes later (the routine is NOT IP-blocked, unlike the
Worker). The real fire URL (with the `trig_` id) is intentionally kept in
the env var, not committed here, since this repo is public; the token is
generated/rotated in the routine's API-trigger settings at
claude.ai/code/routines (shown once — regenerating revokes the old token).
