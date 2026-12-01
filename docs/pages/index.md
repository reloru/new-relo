# `/` — homepage hub

The front page of Crosby: a scannable local dashboard, weather-forward, linking
into every section. Not the full forecast — that moved to `/weather` in the 2026
nav restructure.

| | |
|---|---|
| **Handlers** | `homeHtml(weather, water, news, cal, tropics, lang)` / `homeMarkdown(…)` — `src/features/home.js` |
| **Route** | `PAGE_HANDLERS["/"]` (`src/router.js`); an unregistered path 404s |
| **Spanish** | `/es` (not `/es/`) — same handlers, `lang="es"` |
| **Cache** | `public, max-age=300` |
| **Negotiation** | `Accept: text/markdown` or `?format=md`; `Vary: Accept` |
| **Extra headers** | `Link: linkHeader("/", lang)`, `x-cache`, `x-markdown-tokens` (Markdown only) |

## Content blocks

| Block | Source |
|---|---|
| Hero (`<div class="hub-hero">`: a div, since it has no heading of its own) — "Currently in Crosby, Texas" eyebrow, temp, condition, feels-like, wind spelled out via `dirWord()`, rain chance, NWS `detailedForecast` as the summary, `Updated` stamp | `weather` KV via `loadWeather` — current hour from `currentHourly(data)`, never `hourly[0]` |
| Alerts banner (`alertsBanner()`, **now in `src/features/alerts.js`**) — progressive disclosure: hidden when quiet, compact red banner with count + condensed types + `alertSummaryLine()` for 1–3, count + highest-severity type only for 4+ | `weather` KV `alerts`, ranked by `ALERT_SEVERITY_RANK` |
| Tropics strip (`hubTropicsBanner`) — violet, self-hides when the basin is quiet | `tropics` KV |
| Today (`todayGlance` → `{today, now}`) — day outlook (High, Low, Feels like, Rain chance, UV index, Wind, Gusts), then a "Right now" sub-heading over Humidity, Dew point, Air quality | `weather` KV, incl. the folded-in `uv` and `aqi` objects |
| "What these numbers mean" (`glanceExplainers`) — one native `<details>` with a paragraph per number | static copy; the air-quality one says measured or modeled in one sentence. Display rules (when feels like appears) are on `/methods#weather` |
| Glance date stamp (`glanceStamp`) and data-source footnote (`glanceSourceLine`) | `weather.updated` + `relTime()` |
| Forecast card — the next two periods, then links to hourly, radar and rain totals | `weather` KV |
| Alerts status card — count or "None" | `weather` KV `alerts` |
| Water card — badge + `Updated` stamp, and the detail line from `hubWaterSummary`: the worst gauge when one is at action stage or above, "No gauge near Crosby is at flood stage" when all are normal, or why it is unavailable | `water` KV |
| Local news card — three headlines and a "More headlines" link | `news` KV via `loadNews` (blocklist-filtered) |
| Crosby ISD calendar card — three events and a "Full school calendar" link | `calendar` KV |

**Escaping is at render, not at construction.** `hubWaterSummary` returns
`label` and `detail` as raw text; `homeHtml` applies `esc()` at the point of use
and `homeMarkdown` emits them as-is. The struct feeds both renderers, so
escaping inside it is wrong for one of them — it previously sent `&amp;` into
markdown for a gauge name containing "&", and forced a tag-stripping regex
downstream that CodeQL flagged. Don't reintroduce `esc()` in the summary.

**Aggregate-row mechanics.** Feels like / Rain chance / Wind / Gusts are max or
range over the **remaining** hours of the CT calendar day — past hours are
excluded even when the NWS product still carries them. Feels like shows only
when that maximum is at least `FEELS_LIKE_GAP` (3°) above the high, the rule
`feelsLikeF()` applies everywhere else; until 2026-12-01 a value equal to the
high showed (audit UI-9). UV is the EPA forecast's
whole-day peak. In the evening, when NWS drops today's daytime period, the High
row relabels to "High tomorrow" and UV follows it: "UV tomorrow" / "UV mañana"
with tomorrow's EPA peak, hidden in the gap before EPA publishes tomorrow
(~6–7 PM CT).
Labels are bare metric names; the time basis lives in the "Right now" group
heading and in each metric's explainer. Rationale:
`docs/investigations/2026-07-10-today-at-a-glance.md`.

**Never render whole alert products here.** One Special Weather Statement once
ate 80% of the mobile page. **`/weather` was the last page still breaking this
rule** — it rendered full alert articles above its own hero until 2026-08-25,
so a severe-weather day pushed the forecast off the first screen exactly when
it was worth reading. It now uses the same `alertsBanner()`. Full products
render only on `/alerts` and
`/weather`.

## Data

Five datasets loaded with `Promise.all`, so one slow source cannot serially block
the front page. Each `.catch`-degrades to an empty shape rather than blanking the
page: `loadWeather` → `{hourly:[], periods:[], alerts:[], updated:null}`,
`loadWater` → `{gauges:[]}`, `loadNews` → `{items:[]}`, `loadCalendar` →
`{events:[]}`, `loadTropics` → `{storms:[]}`.

A throw outside that `Promise.all` renders `renderError` with a 502. Because
each of the five loaders degrades individually, a throw that reaches here is
not attributable to any one upstream, so the page says "a data source" rather
than naming one.

## Canonical & sitemap

- Canonical `https://crosbynews.com/` · Spanish `https://crosbynews.com/es`
- `hreflangTags("/")` — `en-US`, `es-MX`, `x-default` → English
- In `PAGE_PATHS`, so the response also carries `Link: rel="canonical"`
- `sitemap.xml`: yes — `changefreq: hourly`, `priority: 1.0`, `lastmod` present

## Meta

- Title and description are per-language, built in `homeHtml`. The description is kept under ~155 characters (EN 147, ES 155) so search results show it whole
- OG title/description/type; `og:url` = canonical
- `<meta name="msvalidate.01">` — the Bing Webmaster verification, which lives on
  the root because that is the URL Bing has on file. Do not move it.
- JSON-LD: `JSONLD_SITE` only (`WebSite` + `Organization` `@graph`)
- `sharedHead(lang)` (`src/seo.js`): viewport, `theme-color` `#0b3d61`, `og:site_name`, `og:locale` (`en_US` or `es_MX`, the other as `og:locale:alternate`), absolute `og:image` (`/og-image.png`, 512×512 PNG with type/width/height/alt), `twitter:card`, PNG tab icons, inline 180px PNG `apple-touch-icon`, `<link rel="manifest">`

## CSP

Inlines `HOME_SCRIPT` (`src/assets/client-scripts.js`) in a `<script>` block — 15-minute auto-refresh, service
worker registration, and WebMCP tool registration (`get_crosby_forecast`,
`get_crosby_alerts` via `navigator.modelContext`, backed by `/api/weather`).

`contentSecurityPolicy()` allow-lists it by SHA-256 of the constant's exact
bytes, computed at runtime from the same constant that is inlined — so the hash
cannot drift from the script. `/` and `/weather` are the only two pages that
carry `HOME_SCRIPT`.

## Locale

`/es` renders the same handlers with `lang="es"`. Short conditions go through the
`ES_SHORT` dictionary; period names, wind, and directions through
`ES_PERIOD`/`ES_WEEKDAY`/`ES_DIR`. The NWS `detailedForecast` used as the hero
summary line **stays in official English** — NWS publishes no Spanish forecast
API — with `ES_NWS_NOTE` explaining why. The language toggle in the topbar links
the paired URL without redirecting.
