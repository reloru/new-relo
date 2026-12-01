# `/burn-ban` — Harris County burn ban status

Current outdoor-burning ban status for Harris County, TX (which includes
Crosby) from the Texas A&M Forest Service.

| | |
|---|---|
| **Handlers** | `burnbanHtml(data, lang)` / `burnbanMarkdown(data, lang)` — `src/features/burnban.js` |
| **Route** | `PAGE_HANDLERS["/burn-ban"]` (`src/router.js`) |
| **Spanish** | `/es/burn-ban` |
| **Cache** | `public, max-age=1800` |
| **Negotiation** | `Accept: text/markdown` or `?format=md`; `Vary: Accept` |
| **Nav label** | "Burn Ban" / "Prohibición de quemas" (`m-only`, under Weather) |

## Content blocks

| Block | Source |
|---|---|
| Status panel — green "no ban" / orange "ban in effect" / gray "status unavailable" | `burnban` KV |
| "Checked \<time\> CT." freshness line, directly under the panel | `data.updated` |
| Status-history line, directly under the freshness line | `burnbanSince(data, lang)` |
| "Right now in Crosby" fire-weather strip — wind/gusts/humidity/rain chance, plus any Red Flag Warning or Fire Weather Watch | `burnbanFireWeather(weather, lang)` from the `weather` KV |
| "Neighboring counties" — two lines, counties with and without a ban | `burnbanNeighbors(data)` from the `burnban` KV `neighbors` field |
| "Before you burn" — a lead paragraph, then the 6-item checklist | `burnbanLead(data, lang)` + `burnbanChecklist(lang)` |
| "Common questions" (7 `<details>`: the penalty first, then one telling Crosby County readers this is not their page, among others) | `burnbanFaq(lang)` |
| "Past burn bans" — one link to `/burn-ban/history` | static |
| "Resources" section | `burnbanResources(lang)` |

The Resources list renders as **rows, not bullets** (`.links` / `.link-note`):
the label carries the colour and weight, the note sits under it in `--muted`,
and a `--line` rule separates each entry. As `label &mdash; note` on one
0.92rem line it was eight identically-coloured links stacked with nothing
between them — unscannable, and the first thing a reader reported.

`burnbanLead` / `burnbanChecklist` / `burnbanFaq` / `burnbanResources` are **shared content
objects**: the HTML and Markdown renderers both consume them, per the
site-wide one-object-per-page rule, so the two representations cannot drift.
Each entry carries either a `path` (an English internal path each renderer
localizes its own way — relative for HTML, `canonicalFor` for Markdown) or an
absolute external `url`.

## Safety framing — the load-bearing part

This page is a search landing page for "is there a burn ban," so the green
panel is the most misreadable element on the site. Two claims must not blur:

- **"No ban" ≠ "you may burn."** Texas has rules that always apply — about
  what may be burned and when — so the county's status is one condition among
  several. `burnbanLead()` exists solely to say this, and it heads the
  checklist rather than floating under the status panel (as a boxed callout
  there it read as a detached cut-out and left the checklist looking
  unrelated).

  **Phrasing trap:** an earlier version said Texas "restricts outdoor burning
  statewide whether or not a ban is in effect." Readers took that as a
  standing never-burn-anything order. "Texas has its own rules about what
  you're allowed to burn and when" is the same fact without the false
  implication. Don't regress it.

- **Everyday words only.** This page is read mid-decision by people who are
  not lawyers. "The order in force is what controls", "permitted under",
  "the material is allowed" — all replaced. Checklist headings are
  instructions ("Make sure…", "Check…"), not noun labels.
- **Household trash is effectively never burnable in Crosby.** The
  domestic-waste exception applies only where local government does **not**
  provide garbage collection. Crosby has collection. The page's first version
  listed "trash burning" as an example of what a *ban* prohibits, which
  implied it was fine the rest of the year — **do not reintroduce that
  framing.** This now lives in the FAQ ("Can you burn trash in Crosby?")
  rather than the checklist: squeezed into a checklist item it referenced
  "that exception" before defining it, which read as gibberish.
- **Scope is the unincorporated county.** A Harris County ban is issued by the
  county judge / Commissioners Court and covers unincorporated Harris County —
  where Crosby is. Cities inside the county set their own rules, so "anywhere
  in the county" is wrong.

The concrete numbers in the checklist (wind 6–23 mph, one hour after sunrise
to one hour before sunset, 300 ft from neighbouring structures, the never-burn
material list) are the actual requirements of **30 TAC 111.219**, not general
advice. Verify against the rule before editing any of them.

## Status history — two stamps, and why

The KV entry carries **two** history stamps, and conflating them makes the
page assert something false:

| Field | Meaning | Moves when |
|---|---|---|
| `trackingSince` | first observation ever recorded | never |
| `statusSince` | first observation of the **current** status | only on a real status flip |

`burnbanHistory(prev, next)` (pure, shared by the cron and `loadBurnBan`'s
cold-warm) carries them forward; **`burnbanSince(data, lang)` is the only
thing allowed to turn them into a sentence.**

The trap: when the two are **equal**, no change has ever been witnessed, so
the honest line is *"No ban in any check since we began tracking on X"*.
Rendering `statusSince` directly would instead say *"No ban reported since
X"*, which a reader takes as **"a ban ended on X"** — invented, on a page
people use to decide whether to light a fire. An active ban prefers TFS's own
`startDate`, which is authoritative rather than inferred from our polling.

`scripts/test-burnban-history.mjs` pins this (wired into CI as **"Check
burn-ban logic"**). Its assertions are mostly about what the page
must *not* say; it was mutation-checked by inverting the equality test, which
turns 5 assertions red.

## Fire weather — negative verdicts only

`burnbanFireWeather(weather, lang)` reads the shared `weather` KV cache and is
**asymmetric on purpose**: it may report that conditions are *not* permitted —
wind wholly outside the 6–23 mph window, gusts over 23, an active Red Flag
Warning or Fire Weather Watch — but it must **never** signal that burning *is*
permitted. A positive verdict would read as legal permission, and legality
depends on the county order, the material, the time of day, and local
restrictions no weather feed can see. **Only add negative signals to that
function.**

A wind range that straddles a boundary ("5 to 10 mph") deliberately produces
no verdict at all; flagging it as too calm would be wrong half the time.

The same test file pins this, including a sweep of every string the function
can emit in both languages for anything readable as permission. Both
invariants were mutation-checked: flagging a straddling range turns 1
assertion red, and leaking a positive verdict turns 3 red.

The strip is loaded failure-tolerantly in the router — a weather-cache miss
degrades `/burn-ban` to its county-status form rather than 502ing it, and
`burnbanFireWeather` returns `null` (strip hidden) when there is nothing to
say.

Resolution is bounded by the refresh cadence, which is why the copy says "in
our checks" rather than claiming the hour a county order actually changed.

## Official sources linked

| Constant | URL | Role |
|---|---|---|
| `BURNBAN_OFFICIAL_URL` | `tfsweb.tamu.edu/…/burn-bans-and-information/` | TFS statewide tracker — the data source, **not** the issuing authority |
| `BURNBAN_COUNTY_URL` | `hcfmo.net/Resources/Wildfire-Burn-Bans` | Harris County Fire Marshal — the local authority and the order's exceptions |
| `BURNBAN_STATE_RULES_URL` | `tceq.texas.gov/goto/rg-049` | TCEQ "Outdoor Burning in Texas" (RG-049) — the statewide rules |
| `BURNBAN_MAP_URL` | `tfsfrp.tamu.edu/wildfires/DecBan.png` | TFS statewide burn-ban map |
| `BURNBAN_DROUGHT_URL` | `droughtmonitor.unl.edu/…?fips_48201` | US Drought Monitor, Harris County (linked from `/burn-ban/history`) |

The last two are **linked, never embedded.** Embedding either would need an
origin proxy (the CSP allows no external image host) *and* would trigger the
Drought Monitor's reproduction-attribution requirement — too much cost for a
statewide graphic on a county page. Linking incurs neither.

All three were verified to return 200 when the page shipped. A dead link on a
safety page is a real defect — recheck them when touching this section.

## Data

Cron + KV, key `burnban`, cron-owned, refreshed every tick (15 minutes). It
was gated at 12h, then 4h; on 2026-11-16 the Fire Marshal's Office lifted the
ban, the Forest Service map followed the next day, and the 4h gate added hours
on top of that. One small ArcGIS query per tick costs nothing worth saving.

`fetchBurnBan()` queries TFS's public ArcGIS FeatureServer
(`gis.tfs.tamu.edu/.../EOC/BurnBan/FeatureServer/0/query`) filtered to
`County='Harris'`. Response quirks handled explicitly:

- `BurnBan` is the **string** `"Yes"`/`"No"`, not a boolean.
- `StartDate` is **epoch milliseconds** (or `null` with no active ban), not ISO.
- `FIPS` is space-padded to 10 characters by Esri convention.
- The endpoint can return **HTTP 200 with a JSON error body** on a malformed
  query — `fetchBurnBan()` checks for that shape (`json.error`) before
  trusting `features`.
- The response is matched to the Harris County feature explicitly (not just
  `features[0]`), so a future change to the query that widens the result set
  can't silently return the wrong county's status.

`fetchBurnBan()` **throws** on any of the above going wrong — a non-200, the
error-body shape, a missing Harris County feature, or an unrecognized status
string — so a transient TFS outage never wipes the last good status.
`loadBurnBan()` cold-warms, degrading to `{ status: null }` on total failure.

Worker reachability to `gis.tfs.tamu.edu` was canary-verified from the
deployed runtime — a temporary debug route, a real 200 with a real body
(observed: `BurnBan: "No"`, `FIPS: "201       "`), then removed — before any
feature code was written against it.

On throw: `renderError`, 502.

### A lift the Fire Marshal's Office announces first

The Forest Service map follows what counties report and can trail the county:
the Fire Marshal's Office lifted the ban on 2026-11-16 and the map still listed
it on the morning of 2026-11-17. So while the map says "Yes", the cron also
reads the office's homepage (`fetchHcfmoLift()`, `HCFMO_HOME_URL`).
`parseHcfmoLift()` finds "the burn ban in unincorporated Harris County was
lifted <date>" or "has been lifted, effective <date>" (the sentence and the
graphic's alt text) and returns the latest date, unless the same page dates a
newer ban (approved, issued, enacted, in effect, in place).
`applyHcfmoLift()` uses it only to turn the map's "Yes" into "No", only when
the map dates the ban's start, and only for a lift on or after that start, so
an old slide never hides a new ban. The entry keeps the map's reading
(`mapStatus`, `mapStartDate`) and the announcement (`liftedBy: { day, url }`).
The status line then reads "Lifted by the Harris County Fire Marshal's Office
on <day>. The Texas A&M Forest Service map still lists a ban.", and the record
closes the open ban on the office's day (`end_source = 'fmo'`). When the map
later shows "No" too, `burnbanHistory()` keeps `liftedBy` for as long as
there is no ban, so the line becomes "Lifted by the Harris County Fire
Marshal's Office on <day>." rather than dating the end by the map's flip. A failed read
of the homepage is logged and changes nothing. Worker reachability was
canary-verified from the deployed runtime before this shipped (see the PR).
Tested by `scripts/test-burnban-hcfmo.mjs` against the homepage as served on
2026-11-17 (`scripts/fixtures/hcfmo/`).

## Canonical & sitemap

- Canonical `https://crosbynews.com/burn-ban` · Spanish `/es/burn-ban`
- `hreflangTags("/burn-ban")`
- In `PAGE_PATHS` → `Link: rel="canonical"`
- `sitemap.xml`: yes — `changefreq: daily`, `priority: 0.5`, no `lastmod`

## Meta

- Per-language title and description built in `burnbanHtml`. The `<title>`
  is "Harris County Burn Ban Status — Crosby, TX — crosbynews.com" and, in
  Spanish, the shorter "Prohibición de quemas del condado de Harris —
  crosbynews.com", which keeps it under the 70 characters `test-routes` allows
- OG title/description/type/url
- JSON-LD: `JSONLD_SITE` only
- `sharedHead(lang)` (`src/seo.js`): viewport, `theme-color` `#0b3d61`, `og:site_name`, `og:locale` (`en_US` or `es_MX`, the other as `og:locale:alternate`), absolute `og:image` (`/og-image.png`, 512×512 PNG with type/width/height/alt), `twitter:card`, PNG tab icons, inline 180px PNG `apple-touch-icon`, `<link rel="manifest">`

## CSP

No inline script.

## Freshness — its own line, not a trailing clause

`data.updated` used to render as the last clause of the long intro sentence
("...rechecked about every 12 hours. Checked 1:15 AM CT."), where a reader
reported missing it entirely. It's now its own bold line directly under the
status panel, ahead of the status-history line — "is this still true right
now" is the first question on a page read mid-decision, before "how long has
it been true." Same `.checked`/`.since` bold/`--ink` treatment so the two read
as one voice; HTML and Markdown carry it identically.

## Locale

All copy on this page is site-authored editorial text (not live third-party
prose), so it's fully translated via `T()` — unlike NWS forecast/alert text,
there's no "stay in official English" exception here. "Harris County" and
"Crosby" are proper nouns and stay as-is in Spanish.

The Spanish checklist keeps the official English alert names in parentheses
("Alerta de Bandera Roja (Red Flag Warning)") — a reader scanning for a
warning will see the English term on NWS products, so the Spanish page teaches
both, the same convention `ALERT_GUIDE_ES` uses on `/alerts`. The English
names (the entry's `en` list) are marked `lang="en"` in HTML.

## Snippet control

The checklist, guide, and FAQ sit inside `data-nosnippet`. That is deliberate:
the page ranks for "crosby texas burn ban", and the snippet that should win is
the **status**, which holds for weeks and prints its own "in effect since"
date. The intro and the status panel are left snippet-able. This is the one
page where the guides stay excluded (`docs/ops/search.md` has the site-wide
rule); revisit only with search-result evidence. The "Right now in Crosby"
wind and humidity strip is also `data-nosnippet`, for the opposite reason: it
is stale within the hour.

## Neighboring counties

The seven counties bordering Harris (`BURNBAN_NEIGHBORS`: Brazoria, Chambers,
Fort Bend, Galveston, Liberty, Montgomery, Waller, from the Census Bureau's
`county_adjacency2024.txt`) come from the same TFS query as Harris
(`where=County IN (...)`). The strip lists them in two lines, "Burn ban" and
"No burn ban", with `data-nosnippet`; it is hidden when the cached entry has
no neighbors.

Harris alone decides the page. A neighbor whose row is missing or whose
`BurnBan` is not "Yes"/"No" is dropped from the strip, and the fetch still
succeeds; only a missing or unrecognized Harris row throws. An entry cached
before the strip shipped had no `neighbors` field; the cron refreshes the
entry every tick, so such an entry lasted at most 15 minutes. Tested by
`scripts/test-burnban-neighbors.mjs` ("Check burn-ban neighbors" in CI).

## Past burn bans

The record of past bans has its own page one level down,
[`/burn-ban/history`](burnban-history.md). This page links to it in a short
"Past burn bans" section after the questions and no longer reads D1, so a D1
failure cannot touch it.

