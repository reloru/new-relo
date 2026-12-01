# `/tropics` — Atlantic tropical outlook

Active Atlantic storms from the National Hurricane Center, the areas it is
watching for development, plus what hurricane season actually means for Crosby.

| | |
|---|---|
| **Handlers** | `tropicsHtml(data, lang)` / `tropicsMarkdown(data, lang)` — `src/features/tropics.js` |
| **Route** | `PAGE_HANDLERS["/tropics"]` (`src/router.js`) |
| **Spanish** | `/es/tropics` |
| **Cache** | `public, max-age=900` |
| **Negotiation** | `Accept: text/markdown` or `?format=md`; `Vary: Accept` |
| **Nav label** | "Tropics" / "Trópicos" (`m-only`, under Weather) |

## Content blocks

The status panel has **four** states, and which one shows is the load-bearing
part of this page:

| State | Condition | Panel |
|---|---|---|
| Named storms | `storms.length` | violet, storm cards below |
| Areas under watch | no storms, `disturbances.length` | **amber**, watch cards below |
| Confirmed quiet | no storms, `disturbances` is `[]` | green all-clear |
| Unknown | `disturbances` is `null` | grey "outlook unavailable" |

**The green all-clear requires BOTH lists to be empty.** Until 2026-08-24 it
was drawn whenever `storms` was empty, which is how the page showed "Nothing
active in the Atlantic" while NHC was watching AL95 at 50% and AL96 at 60% —
see "Two NHC products" below. `disturbances: null` is deliberately NOT the
same as `[]`: an unreadable outlook must never render as a confirmed quiet
basin.

| Block | Source |
|---|---|
| Violet storm cards — classification + name, winds (mph), pressure (mb), position, movement direction, official advisory link | `tropics` KV |
| Amber watch cards — area name, invest id, 48-hour and 7-day formation chance + category | `tropics.disturbances` |
| Muted outlook note under the status panel — when NHC published the outlook (`<time>`), and from December 1 to May 14 that NHC then issues only special outlooks, so the latest can be weeks old | `tropicsOutlookNote()` from `tropics.outlookIssued` and the Central-time date (`inRoutineOutlookSeason()`, May 15 – Nov 30) |
| Muted basin note under the status panel — why a Pacific storm the reader just saw is not here | `tropicsBasinNote()` from `tropics.otherBasins` |
| Evergreen "hurricane season and Crosby" guide — inland rain flooding is the local threat, not surge; watch vs warning; links to NHC, `/alerts`, `/water`, `/emergency` | static |

A formation chance is **not a forecast track**, and both the panel and the
watch section say so. The percentage is the chance a cyclone forms at all; it
carries no information about where one would go. Watch cards are deliberately
styled lighter than storm cards — an area at 40% is not a storm, and giving it
equal visual weight overstates it to someone already anxious.

`NHC_CLASS` is a hand dictionary mapping NHC classification codes to human
labels. **`PTC` is post-tropical, not potential** — NHC advisories for systems
carrying it are headed "Post-Tropical Cyclone <name>". The code NHC uses for a
potential tropical cyclone is undocumented, so none is mapped; an unmapped code
renders as itself. Winds are converted from NHC's **knots** (`intensity`) with
`ktToMph` — `kt × 1.15078`, rounded to the nearest 5, matching NHC's own
advisory rounding. Movement is shown as a **compass direction only**
(`degToCompass`), because `movementSpeed`'s unit is not clearly documented
upstream and guessing it would put a wrong number on a hurricane page.

## Atlantic only — and saying so

`/tropics` shows Atlantic systems and nothing else: `fetchTropics()` keeps only
storm ids beginning `al`, because Pacific storms form on the far side of Mexico
and do not reach Crosby.

That filter is right, but its **silence** was not. On 2026-08-24 NHC's front
page led with "…ISELLE NEAR HURRICANE STRENGTH…" — an Eastern Pacific storm
(`ep092026`, 19.2°N 118.0°W) — while this page said nothing about it, and the
site owner reasonably read that as a fault. All four active systems that day
were Pacific (`ep`/`cp`); the Atlantic had zero named storms.

`tropicsBasinNote(data, lang)` renders one muted line under the status panel
saying so, and **names** the other-basin storms when there are any:

> Only Atlantic systems appear here. The National Hurricane Center is also
> tracking Iselle and Ten-E in the Pacific. Pacific storms form on the other
> side of Mexico and do not reach Crosby.

Naming them is the point — a generic "Atlantic only" disclaimer still leaves
the reader to work out which basin the name they just read belongs to. The
names come from the same `CurrentStorms.json` fetch (`otherBasins`), so this
costs no extra request. A KV entry written before this shipped has no
`otherBasins` and falls back to the un-named form, which is a complete
sentence; it self-heals on the next cron write.

**Do not lower-case the splice.** An earlier draft built the no-storms branch
by lower-casing the first letter of the trailing clause and shipped "pacific
storms form on the other side of Mexico". Each branch is a whole sentence, and
the test sweeps both languages for a lower-cased proper noun.

One nuance kept OUT of the page copy: East Pacific remnants can occasionally
push moisture into Texas after crossing Mexico. That arrives as an ordinary NWS
rain forecast or flood alert — already carried on `/weather` and `/alerts` —
not as a tropical threat, and saying so here would undercut the line's purpose.

## Two NHC products, and why one was not enough

`CurrentStorms.json` lists **named/numbered cyclones only**. Everything NHC is
watching before it earns a name — the shaded areas with percentages on the
graphical outlook — lives in a completely separate product, the **Tropical
Weather Outlook** (`nhc.noaa.gov/xml/TWOAT.xml`).

Reading only the first produced a page that was *true and wrong*: on
2026-08-24, in peak season, `/tropics` rendered a green "Nothing active in the
Atlantic" while NHC's outlook carried AL95 at 50% and AL96 at 60% over seven
days. Nothing failed. `CurrentStorms.json` was correctly empty, `/api/health`
reported the feed `ok`, and the only visible symptom was `hoursSinceChange`
sitting at 263h. Same shape as a burn-ban page saying "no ban": literally
accurate, read as "nothing to watch".

The TWO has **no JSON form** — it is forecaster prose — so it is parsed the way
the pollen scrape is: permissively, and pinned offline by
**`scripts/test-two-parse.mjs`** (CI step "Check tropical outlook parsing")
against real bulletins. Two structural rules do the work:

- **A heading is always preceded by a blank line.** Without that requirement, a
  prose sentence ending in a colon becomes the "area" and steals the
  percentages that follow it — a plausible-looking, fabricated disturbance.
- **A heading with no formation chance under it is not a disturbance.** NHC
  writes `Special Feature:` sections and similar; kept, they render as an area
  with null percentages that NHC never assigned.

### Untrusted upstream text

Everything parsed out of the bulletin is **sanitised at the parse boundary**,
not in a renderer, because `area` and storm `name` each reach four consumers —
HTML (escaped by `esc()`), Markdown (**no escaper at all**), the MCP text
block, and the JSON API. Fixing one renderer would leave three.

`safeAreaName()` holds them to a place-name allowlist, and `twoTextFromRss()`
strips tags to a fixpoint, decodes entities in a **single pass**, strips again,
then drops residual angle brackets. The staged `.replace().replace()` decode
that shipped first let `&lt;script&gt;` through the strip as inert text and
then decoded it into live markup — `/tropics?format=md` emitted a working
`<script>` tag. That is the same asymmetry that produced
`scripts/test-decode-entities.mjs` in the news pipeline; six payloads are
pinned against it here.

`twoTextFromRss()` picks the bulletin **by content**, not position — the channel
description and a "NOAA logo" item both appear before the real one, so taking
the first `<description>` silently yields zero disturbances.

## Data

Cron + KV, key `tropics`, cron-owned, refreshed about hourly all year
(`tropicsDue()`: the entry is over an hour old). Until 2026-12-01 it was daily
from December through May, which made the green panel's "checks again about
every hour" false for half the year, polled May 15–31 daily while NHC issued
four routine outlooks a day, and could leave an off-season Special Tropical
Weather Outlook unread for a day. Hourly costs two small NHC requests and one
KV write an hour. `fetchTropics()` reads **both** upstreams in one call, so a single
KV write carries a consistent pair: `CurrentStorms.json` filtered to the
Atlantic basin (storm ids beginning `al`, since Pacific storms do not threaten
Crosby), and the TWO.

Both **throw on failure**, so a transient NHC outage never wipes the last
snapshot — and, critically, a failure to read the outlook throws rather than
writing `disturbances: []`. An empty list has to mean "NHC is watching
nothing", never "we could not ask".

`loadTropics()` cold-warms when `disturbances` is not an array, which also
migrates entries written before the outlook shipped — a legacy snapshot would
otherwise render as "nothing being watched", reintroducing the exact
false-negative. Total failure degrades to `disturbances: null` (the grey
panel), not `[]`.

An **empty `storms` array is the normal quiet-basin state, not an error** — but
on its own it is NOT an all-clear.

Worker reachability to `www.nhc.noaa.gov` was canary-verified from the deployed
runtime — a temporary debug route, a real 200 with a real body, then removed —
before any feature code was written against it.

On throw: `renderError`, 502.

## Canonical & sitemap

- Canonical `https://crosbynews.com/tropics` · Spanish `/es/tropics`
- `hreflangTags("/tropics")`
- In `PAGE_PATHS` → `Link: rel="canonical"`
- `sitemap.xml`: yes — `changefreq: daily`, `priority: 0.6`, no `lastmod`

## Meta

- Per-language title and description built in `tropicsHtml`
- OG title/description/type/url
- JSON-LD: `JSONLD_SITE` only
- `sharedHead(lang)` (`src/seo.js`): viewport, `theme-color` `#0b3d61`, `og:site_name`, `og:locale` (`en_US` or `es_MX`, the other as `og:locale:alternate`), absolute `og:image` (`/og-image.png`, 512×512 PNG with type/width/height/alt), `twitter:card`, PNG tab icons, inline 180px PNG `apple-touch-icon`, `<link rel="manifest">`

## CSP

No inline script.

## Locale

Classification labels via `tropicsClassLabel(code, lang)`; guide copy via `T()`.
**Storm names and advisory text stay in NHC's official English** — the same
policy as NWS text. A watched area's name ("Western Caribbean Sea") is marked
`lang="en"` on `/es/tropics` and in the `/es` home banner
(`tropicsDisturbanceLineHtml()`), pinned in `test-display` (2026-12-01 audit,
UI-8).

## Related surface

`hubTropicsBanner` puts a violet strip on the homepage when storms are active
and self-hides when the basin is quiet. It is deliberately calmer than the red
alerts banner.

## Outlook date

`outlookIssued` is the outlook item's RSS `pubDate`: when NHC published it,
which runs a little ahead of the nominal time in the product header (the
7:00 AM EST outlook of 2026-11-30 was published at 11:14 UTC). The page and
the MCP text therefore say "published", not "issued". NHC issues routine
Atlantic outlooks at 1 AM, 7 AM, 1 PM and 7 PM Eastern from May 15 through
November 30 and special ones "when there have been important changes"
(nhc.noaa.gov/aboutnhcprod.shtml), so from December 1 to May 14 the page shows
an outlook that can be weeks old, dated, with a sentence saying why.
`scripts/test-tropics.mjs` pins the cadence, the season boundary in Central
time, and the sentences in both languages, Markdown and MCP.
