# `/uv` — UV index

The EPA's UV index forecast for Crosby's ZIP code (77532): the day's peak, the
current hour when the day is today, the forecast hour by hour, and the EPA's
guidance for each band. Linked from the `/weather` "Sun, air and pollen" UV row.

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
