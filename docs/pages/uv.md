# `/uv` — UV index

The EPA's UV index forecast for Crosby's ZIP code (77532): the day's peak, the
current hour when the day is today, the forecast hour by hour, and the EPA's
guidance for each band. Linked from the `/weather` "Sun, air and pollen" UV row.

While EPA's hourly product is down, the numbers are uvindexapi.com's hourly
forecast instead (`fetchUv()` in `src/features/air.js`), and the page says so.
If that is down too, EPA's daily peak when it is for today, then OpenUV.io's
hourly forecast (below), then EPA's daily peak for an earlier date.

## Fallback: uvindexapi.com

- Order: EPA hourly, then uvindexapi.com, then EPA's daily peak. uvindexapi.com
  is fetched only when EPA's hourly product fails, with an 8-second timeout.
- What it is: a free API that says its data comes from NOAA. The operator is
  not named, there is no uptime promise, the data refreshes once a day (about
  7 PM UTC), and the limit is 1,000 requests a day per IP. Checked
  2026-12-02: its values fall on overcast days, so they are cloud-adjusted
  like EPA's, and its Nov 30 peak (3.9) matched EPA's (4).
- Shape: `parseUvIndexApi()` rounds to whole numbers, keeps 6 AM to 6 PM
  Central, today to two days ahead, and refuses a response not in
  `America/Chicago`. The snapshot is tagged `source: "uvindexapi"`, and
  `carryUvToday()` never mixes the two sources' rows in one day.
- Licence: CC BY-SA 4.0, with "a visible link to uvindexapi.com on any page
  where the UV Index data is displayed". While it is the source,
  `uvAttributionHtml()` adds that link to the footer of `/uv`, `/weather` and
  the front page, `/uv` names it above the numbers, and `/api/weather` and
  MCP `get_current_conditions` carry `source`, `attribution` and `license`.
- Health: the `uv` row stays `ok: false` while EPA's hourly product is down,
  and names the fallback (`docs/endpoints/api/health.md`).
- Tested by `scripts/test-uv-fallback.mjs`.

## Fallback: OpenUV.io

- On the owner's free key, the Worker secret `OPENUV_API_KEY` (50 requests a
  day). Never put the key in the repo.
- Used only after EPA hourly, uvindexapi.com and a today-dated EPA daily peak
  have all failed. Fetched only by the cron (`fetchWeather(env, { cron: true })`),
  never on a request's cold warm, at most once every 2 hours: two calls, today
  and tomorrow, each with `dt` (without it, a call at 04:00 UTC returned the
  previous day). Every attempt is recorded in the `openuv` KV key, failed or
  not. A 401/403 or fewer than 10 requests left stops calls for 12 hours.
- Shape: `parseOpenUv()` rounds `uv_time` (stamped a few seconds off the
  hour) to the nearest hour, keeps 6 AM to 6 PM Central, rounds values.
- Terms: display to the site's own visitors is allowed; passing the data on
  is not ("under no circumstances whatsoever may You transfer ... outside of
  your application(s)"). So `uvForExport()` removes it from `/api/weather`
  (values null, `source` says why), MCP `get_current_conditions` and the
  `crosby_briefing` prompt. The pages name OpenUV.io with a link.
- Clear-sky, by OpenUV's own FAQ: "The clear sky UV Index at sea level is
  first calculated from the solar zenith angle (SZA) and from ozone forecast
  fields", with NIWA's model and NASA's OMI OMTO3e ozone, then factored for
  elevation and sun-earth distance. Cloud correction is left to the client,
  and the FAQ gives the factors and invites apps to apply them.
- Cloud correction: `fetchWeather()` fetches the NWS gridpoint forecast
  (`forecastGridData` from the points call, about 270 KB) only when OpenUV is
  the source, and `applyCloudCover()` multiplies each hour's raw value by
  `openUvCloudFactor()` of that hour's `skyCover` percent: below 20% ×1,
  20–70% ×0.89, 70–90% ×0.73, 90% and up ×0.31, then rounds. The FAQ's
  rain/sleet/snow rule is not applied (NWS gives precipitation as a
  probability). `uv.cloudAdjusted` is true only when every hour had a sky
  value; otherwise the clear-sky numbers show and `/uv` says the adjustment
  is not available. Rows keep `raw` and `sky`. Prior art: a public Home
  Assistant config (bacco007/HomeAssistantConfig) applies the same factors as
  a separate "UV Index (Cloud Effect)" sensor.
- Seen 2026-12-02 from the Worker: its Dec 2 forecast matched Dec 1's (peak
  3.5) although Dec 2 was forecast overcast. On clear Dec 1 its peak (3.5) was
  below uvindexapi.com's (4.1).
- The FAQ's "50 reqs per sec from one IP Address" is a per-second rate limit;
  the free key's cap is 50 a day (`x-ratelimit-limit: 50`).

| | |
|---|---|
| **Handlers** | `uvHtml(data, lang)` / `uvMarkdown(data, lang)` — `src/features/uv.js` |
| **Route** | `PAGE_HANDLERS["/uv"]` (`src/router.js`), `load: weatherData` (the `weather` KV entry carries `uv`) |
| **Spanish** | `/es/uv` |
| **Registry** | section `weather`, mobile-menu nav "UV Index" / "Índice UV", feeds `uv` |
| **Cache** | `public, max-age=900` |

## Content blocks

| Block | Snippet |
|---|---|
| Tab row (`weatherTabs()` in `src/chrome.js`), first in `<main>`: Weather, Hourly, Radar, Rain, UV, Alerts, with this page marked current. Not in the Markdown version | static |
| Panel: the peak, its category (`uvCategory`), "Peak today" or "Peak tomorrow" with the day, and "Right now" when the day is today and EPA has the current hour. Coloured by category with `/air`'s band fills (`.u-*`, checked by `test-contrast`) | `data-nosnippet` |
| What to do: the EPA band text for the peak (`uvBand`) | `data-nosnippet` |
| Above the panel, while the numbers are uvindexapi.com's: a line saying the EPA's hourly forecast is not available and linking uvindexapi.com | `data-nosnippet` |
| Hour by hour: one bar per EPA hourly row for the day, scaled to the day's highest, coloured by category (`.b-*`, bar fill only) | `data-nosnippet` |
| Without hourly rows (EPA's hourly product down): the daily peak alone, and a line saying the hours are not available right now. Without any UV data: a line saying so, no panel | `data-nosnippet` |
| "Checked" stamp: the weather cache's refresh | quotable |
| How to read the UV index: the EPA's three bands (0–2, 3–7, 8+) with its guidance, quoted from `EPA_UV_SCALE_URL`, and its shadow rule | quotable |

## Which day

`uvFocusDate()` (`src/features/air.js`): today, or tomorrow once NWS's first
daytime period is tomorrow's (the evening). `/weather`'s UV row uses the same
function, so the two always describe the same day. The peak is `uvPeakOn()`:
hourly rows when the day has midday hours, EPA's daily peak otherwise.

## The guidance

The EPA's UV Index Scale page (checked 2026-11-28, page dated June 15, 2026)
groups the index into three bands: 1–2 Low, 3–7 Moderate to High, 8+ Very
High to Extreme, each with one paragraph of guidance, plus the shadow rule.
The page quotes those and shows the five EPA/WHO category names
(`uvCategory`) beside each value. It says nothing of clouds or reflective
surfaces, so neither does this page. The table's first range reads 0–2
because EPA's hourly rows include 0.

## Meta, CSP

Title "Crosby, TX UV Index" / "Índice UV de Crosby, TX"; description names the
EPA, the peak, the hours and the guidance, with no live value. JSON-LD
`JSONLD_SITE` only; no inline script. The bars use inline `style="width:…"`.

## Tested

`scripts/test-display.mjs`, against the fixture clock (Tue Nov 10, 10:20 PM
CST) with EPA rows written into the fixture: tomorrow's peak of 5 with its
day, the 3–7 guidance, the 1 PM and 2 PM bars, Spanish and Markdown; EPA's
daily peak alone (8, very high, the 8+ guidance, the missing-hours line); no
UV data at all; and the `/weather` UV row linking `/uv`. `test-routes`,
`test-wording`, `test-freshness` and `test-contrast` cover it with every page.
