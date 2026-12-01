# `/weather` — the Crosby forecast

Laid out for the questions people bring: how warm is it, will it rain, what
do the next hours hold, is the air or the pollen bad. How each number is
obtained lives on `/methods` ("Weather, forecast and alerts", "Air quality and
UV", "Pollen and mold"), linked from the button row at the bottom, not repeated
beside the numbers.

| | |
|---|---|
| **Handlers** | `renderHtml(data, lang, burnban, pollen)` / `renderMarkdown(...)` — `src/features/weather.js` |
| **Route** | `PAGE_HANDLERS["/weather"]` (`src/router.js`) loads weather, burn ban and pollen in parallel; a burn-ban or pollen failure drops only its line |
| **Spanish** | `/es/weather`, same handlers, `lang="es"` |
| **Registry** | feeds `weather`, `pollen` (sitemap `<lastmod>`) |
| **Cache** | `public, max-age=300` |
| **Negotiation** | `Accept: text/markdown` or `?format=md`; `Vary: Accept` |
| **Extra headers** | `Link: linkHeader("/weather", lang)`, `x-cache`, `x-markdown-tokens` (Markdown only) |

## Content blocks, top to bottom

Everything live sits in `data-nosnippet` (`test-freshness` checks no
temperature is quotable).

| Block | Source |
|---|---|
| Tab row (`weatherTabs()` in `src/chrome.js`), first in `<main>`: Weather, Hourly, Radar, Rain, UV, Alerts, with this page marked current. Not in the Markdown version | static |
| Active alerts, compact `alertsBanner()` linking to `/alerts` | `weather.alerts` |
| Top panel (`renderHero`): the `<h1>`, "Updated" clock stamp (`clockStamp`, a `<time>`), icon, temperature, condition, "Feels like" (`feelsLikeRawF`, shown whenever it computes), next high and low (`highLow`) | `currentHourly(data)`, `weather.periods` |
| NWS's own sentence for the first period | `periods[0].detailedForecast` |
| Spanish-only NWS note (`ES_NWS_NOTE`) | static |
| Rain in the forecast (`renderRainOutlook`): every period whose short forecast names rain, showers, thunder, drizzle, sleet, snow or storms, or whose chance is `RAIN_POP_MIN` (20)% or more; otherwise "No rain in the forecast through <last period>". The chance shown here and on each 7-day card is `periodPop()`, NWS's value rounded to the nearest 10 the way its own forecast text rounds it (API 66, text "70%", page 70%); before 2026-11-30 the page printed 17% beside text saying 20% (audit UI-7). Inclusion still uses the raw value, and `/api/weather` and the hourly strip keep NWS's numbers as given | `rainPeriods(weather.periods)` |
| Next 12 hours (`renderHourly`): time, icon, temperature, a "Feels" row only when some hour is ≥ 3° off (`feelsLikeF`), rain chance; link to `/hourly` | `nextHours(data)`: starts at the hour covering the clock, never `hourly[0]` |
| Sun, air and pollen (`renderOutdoors` / `outdoorRows`): peak UV today (tomorrow's once today's daytime period is gone, as on `/`; `uvFocusDate()`) linking `/uv`, air quality category and number (", modeled" when not measured) linking `/air`, the worst of tree/weed/grass and mold linking `/pollen` with the count's day ("Friday's count") on a muted line under the value when the count is not today's, sunrise, sunset. Two columns on desktop, one below 300 px of card width (`minmax(min(300px,100%),1fr)`; a fixed 300 px minimum overflowed a 320 px screen). A row with no data is left out | `uvPeakOn`, `weather.aqi`, `pollen` KV, `sunTimesForCtDate` |
| Seven-day forecast cards (`renderDaily`), night periods tinted | `weather.periods` |
| Button row (`linkRow()`): Radar, Rain totals, Water levels, How these numbers are made (`/methods#weather`); the burn-ban line when a ban is in effect | static, `burnban` KV |

The Markdown carries the same blocks in the same order.

## Data

`loadWeather(env)` reads the `weather` KV key; on a missing or stale-shaped
entry it fetches live, warms the cache, and reports `x-cache: miss-warmed` (or
`miss-warmfail`). The cron refreshes the key every 15 minutes.

`fetchWeather(env)` fans out in parallel to NWS (`points` → `forecast` +
`forecastHourly` + active alerts), EPA UV, the AQI chain and the nearby-ozone
cross-reference. The non-NWS calls degrade to `null` rather than block the NWS
refresh. 48 hourly periods are kept.

**UV has two EPA products and a fallback between them.** `fetchUv()` reads the
hourly forecast (`getEnvirofactsUVHOURLY`); when that fails it reads the daily
one (`getEnvirofactsUVDAILY`, a single row: the forecast day's peak).
`uvPeakOn()` uses hourly rows when a date has them and the daily peak
otherwise. With neither, the UV row is left out. Added after EPA's hourly
product answered 404 for every Texas ZIP for more than a day from 2026-11-10.

Derived in-Worker, not NWS fields: `feelsLikeRawF()` / `feelsLikeF()` (heat
index / wind chill) and `sunTimesForCtDate()`.

On a weather load failure: `renderError`, 502.

## Meta

- Title "Crosby, TX Weather Forecast" / "Pronóstico del clima de Crosby, TX"
- Description (both languages) names NWS, the temperature now, when rain is
  expected, the next 12 hours and the seven days; no live value
- OG title/description, `og:type: website`, `og:url` = canonical
- JSON-LD: `JSONLD_SITE` only. No forecast markup: no truthful schema.org type
  exists for a forecast.

## CSP

Inlines `HOME_SCRIPT` (`src/assets/client-scripts.js`), hash-allow-listed by
`contentSecurityPolicy()`. One of only two pages that carry it (the other is
`/`).

## Locale

Same handlers, `lang="es"`. `shortForecast` values go through `ES_SHORT`
(compound "X then Y" split and looked up per segment, unmapped phrases falling
back to English); period names, weekdays, wind and compass directions through
`ES_PERIOD` / `ES_WEEKDAY` / `ES_DIR`; pollen categories through
`pollenCatLabel()`. `detailedForecast` paragraphs and all alert text stay in
NWS's official English, with `ES_NWS_NOTE` saying so.

## Tested

`scripts/test-display.mjs`, against the fixture clock (Tue Nov 10, 2026,
10:20 PM CST): the rain list (Monday at 16% included for its wording, Veterans
Day at 11% and fog left out), the strip starting at 10 PM rather than
`hourly[0]`'s 9 PM, tonight's low before tomorrow's high, the air row measured
and modeled, pollen and mold from today's count and from Friday's, both
languages; a dry week ("No rain in the forecast through Tuesday", Spanish
"hasta el martes") and tomorrow's UV peak from a mutated copy.
`test-freshness` (no quotable temperature, `<time>` stamps), `test-wording`,
`test-contrast`.
