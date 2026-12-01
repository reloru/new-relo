// What a page shows for a given reading.
//
// Each check here guards a place where the page once said something the data
// did not: an air reading labelled "modeled" when it was measured, one lane
// closure listed four times, a raw agency timestamp, a badge whose meaning was
// never given. Expected values are written out by hand from the fixtures.
//
// Run: node scripts/test-display.mjs

import { createHarness } from "./lib/harness.mjs";
import { parseTrafficClosure, uniqueClosures } from "../src/features/traffic.js";
import { aqiObservedIso } from "../src/features/air.js";
import { fishingNote } from "../src/features/fishing.js";
import { eventTitleHtml } from "../src/features/calendar.js";

const failures = [];
const eq = (got, want, what) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${what}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`);
};
const has = (text, needle, what) => { if (!text.includes(needle)) failures.push(`${what}: missing ${JSON.stringify(needle)}`); };
const lacks = (text, needle, what) => { if (text.includes(needle)) failures.push(`${what}: still contains ${JSON.stringify(needle)}`); };

// --- Lane closures: TranStar repeats a closure; the page lists it once. ---

eq(
  parseTrafficClosure({ title: " US-90 Eastbound from Wallisville Rd to Uvalde ", description: "Closed daily  on Monday, November 16 from 9:00 AM to 4:00 PM - Lanes Affected: 1 Inside Lane(s) - Status: Active" }),
  { location: "US-90 Eastbound from Wallisville Rd to Uvalde", schedule: "Closed daily on Monday, November 16 from 9:00 AM to 4:00 PM", lanes: "1 Inside Lane(s)", status: "Active" },
  "a closure's schedule is read with single spaces",
);

const WB = "US-90 Westbound Frontage Road from Uvalde to S Lake Houston Pkwy";
const WEEK = "Closed daily from 9:00 AM to 3:30 PM, Monday, November 16 to Friday, November 20";
eq(
  uniqueClosures([
    { location: WB, schedule: WEEK, lanes: "1 Inside Lane(s)", status: "Inactive" },
    { location: WB, schedule: WEEK, lanes: "1 Inside Lane(s)", status: "Active" },
    { location: WB, schedule: WEEK, lanes: "1 Inside Lane(s)", status: "Inactive" },
    { location: WB, schedule: WEEK, lanes: "2 Outside Lane(s)", status: "Inactive" },
    { location: "FM-2100 Northbound at US-90", schedule: WEEK, lanes: "1 Inside Lane(s)", status: "Inactive" },
  ]),
  [
    { location: WB, schedule: WEEK, lanes: "1 Inside Lane(s)", status: "Active" },
    { location: WB, schedule: WEEK, lanes: "2 Outside Lane(s)", status: "Inactive" },
    { location: "FM-2100 Northbound at US-90", schedule: WEEK, lanes: "1 Inside Lane(s)", status: "Inactive" },
  ],
  "repeats collapse to one row, an active one wins, and different lanes or roads stay apart",
);
eq(uniqueClosures([]), [], "no closures stays an empty list");

// --- Air: AirNow's local stamp becomes an instant. ---

eq(aqiObservedIso("2026-11-10 22:00 CST"), "2026-11-10T22:00:00-06:00", "a winter stamp is Central Standard Time");
eq(aqiObservedIso("2026-07-04 9 CDT"), "2026-07-04T09:00:00-05:00", "a summer stamp with a bare hour is Central Daylight Time");
eq(aqiObservedIso("2026-11-10"), null, "a date with no hour is not turned into an instant");
eq(aqiObservedIso(null), null, "no stamp gives null");

// --- Fishing: the note never repeats the badge. ---

const station = (params) => ({ id: "x", params: Object.fromEntries(Object.entries(params).map(([k, value]) => [k, { value }])) });
eq(fishingNote(station({ do: 9, tempC: 21.6, turb: 18.4 }), "en"), "", "healthy oxygen and nothing else to remark on: no note");
eq(fishingNote(station({ do: 9, tempC: 21.6, turb: 60 }), "en"), "The water is stained, which suits baits with scent or vibration.", "a note is a full sentence");
eq(
  fishingNote(station({ do: 3.2, tempC: 30, turb: 4 }), "en"),
  "Oxygen is low and fish are likely sluggish, so try early morning or near inflows. The water is warm at 86°F, so try deeper, shaded water at midday. The water is clear, which suits lighter, natural-looking baits.",
  "low oxygen, warm and clear water give three sentences",
);

// --- The pages, rendered by the real Worker against the fixtures. ---

const h = await createHarness();
const page = async (path, accept = "text/html") => {
  const res = await h.get(path, { headers: { accept } });
  if (res.status !== 200) failures.push(`${path}: status ${res.status}`);
  return res.text();
};

// The fixture's air reading is measured: PM2.5 60 at Clinton, 2026-11-10 22:00 CST.
const air = await page("/air");
has(air, 'measured <time datetime="2026-11-11T04:00:00.000Z">Nov 10, 2026, 10:00 PM CT</time>', "/air: the reading's time in the site's format");
lacks(air, "2026-11-10 22:00 CST", "/air: AirNow's raw stamp");
lacks(air, " , ", "/air: a space before a comma");
has(await page("/air", "text/markdown"), "Measured Nov 10, 2026, 10:00 PM CT.", "/air as Markdown: the reading's time");
// Titles lead with the place, the way people search.
has(air, "<title>Crosby, TX Air Quality &mdash; crosbynews.com</title>", "/air: title");
has(await page("/pollen"), "<h1>Crosby, TX Pollen and Mold Count</h1>", "/pollen: heading");
has(await page("/es/traffic"), "<title>Tráfico y cierres de carriles en Crosby, TX &mdash; crosbynews.com</title>", "/es/traffic: title");

has(air, '<span class="psite">Clinton</span>', "/air: a measured reading names its monitor");

// /weather against the fixture, whose clock is Tue Nov 10, 2026, 10:20 PM CST.
const weatherMd = await page("/weather", "text/markdown");
has(weatherMd, "- [Air quality](https://crosbynews.com/air): Moderate (60)\n", "/weather as Markdown: the air row, linked to /air");
lacks(weatherMd, "modeled", "/weather as Markdown: a measured reading called modeled");
// The evening: today's daytime period is gone, so the high is tomorrow's.
has(weatherMd, "**63°F**, Chance Showers And Thunderstorms. Feels like 63°. Low 60°, high tomorrow 77°.", "/weather as Markdown: now, feels like, then tonight's low and tomorrow's high");
// Monday is 16% in the API (shown as 20%, the nearest 10, as NWS words it) and NWS words it as a rain chance; Veterans Day (11%, patchy fog) is not.
has(
  weatherMd,
  "## Rain in the forecast\n- Tonight: 70%, Showers And Thunderstorms Likely\n- Saturday Night: 20%, Slight Chance Rain Showers\n- Sunday: 40%, Chance Rain Showers\n- Sunday Night: 30%, Chance Showers And Thunderstorms then Slight Chance Showers And Thunderstorms\n- Monday: 20%, Slight Chance Rain Showers\n\n",
  "/weather as Markdown: every period NWS words as rain, and nothing else",
);
// hourly[0] starts at 9 PM; the hour covering the clock is 10 PM.
has(weatherMd, "| --- | --- | --- | --- |\n| 10 PM | 63°F | Chance Showers And Thunderstorms | 32% |\n", "/weather as Markdown: the 12 hours start at the hour covering the clock");
has(weatherMd, "- [Pollen](https://crosbynews.com/pollen): Low\n- [Mold](https://crosbynews.com/pollen): Heavy\n", "/weather as Markdown: the worst pollen group and mold, from today's count");
lacks(weatherMd, "UV", "/weather as Markdown: a UV row with no UV data");
const weatherHtml = await page("/weather");
has(weatherHtml, '<span class="hour-time">10 PM</span>', "/weather: the strip starts at 10 PM");
lacks(weatherHtml, '<span class="hour-time">9 PM</span>', "/weather: the strip shows the hour already gone");
has(weatherHtml, '<dt><a href="/pollen">Pollen</a></dt><dd>Low</dd>', "/weather: the pollen row links /pollen");
has(await page("/es/weather"), '<dt><a href="/es/pollen">Polen</a></dt><dd>Bajo</dd>', "/es/weather: the pollen row links /es/pollen");

// Lake Houston (HSJT2) has no flood categories in the fixture.
const water = await page("/water");
has(water, '<p class="gauge-th">The National Weather Service defines no flood stages for this gauge.</p>', "/water: the Monitored badge is explained on its card");
has(water, "cubic feet per second (cfs)", "/water: the flow unit is spelled out");
has(water, "Action stage is the level at which", "/water: action stage is defined");
has(await page("/es/water"), "pies cúbicos por segundo (pie³/s)", "/es/water: the flow unit is spelled out");

const fishing = await page("/fishing");
has(fishing, '<span class="fk">Turbidity</span>', "/fishing: the live sensor reading is called turbidity");
has(fishing, "formazin nephelometric units", "/fishing: FNU is spelled out");
has(fishing, "A higher number means cloudier water.", "/fishing: which way the number runs");
lacks(fishing, "oxygen is healthy", "/fishing: a note repeating the badge");
lacks(fishing, '<p class="fnote"></p>', "/fishing: an empty note");

const home = await page("/");
has(home, '<p class="hub-water-detail">No gauge near Crosby is at flood stage</p>', "/: the water card says what All normal means");
has(home, "It is measured by monitors in the Houston area, some miles from Crosby.", "/: the air explainer says the reading is measured");
lacks(home, "Fast, ad-free", "/: a sales word in the description");

// News links are the publisher's; the RSS guid stays the Google link the item
// was first published under, so feed readers don't see every item as new.
const news = JSON.parse(h.kv.store.get("news"));
news.items[0] = { ...news.items[0], gnLink: "https://news.google.com/rss/articles/CBMiTEST?oc=5", link: "https://abc13.com/post/test/1/" };
h.kv.store.set("news", JSON.stringify(news));
const rss = await (await h.get("/news.xml")).text();
has(rss, '<link>https://abc13.com/post/test/1/</link>', "/news.xml: the publisher link");
has(rss, '<guid isPermaLink="false">https://news.google.com/rss/articles/CBMiTEST?oc=5</guid>', "/news.xml: the guid stays the Google link");
has(await page("/news"), 'href="https://abc13.com/post/test/1/"', "/news: the publisher link");

// A modeled reading is still labelled as one.
const weather = JSON.parse(h.kv.store.get("weather"));
weather.aqi = { ...weather.aqi, measured: false, source: "open-meteo", observed: null, dominantSite: null };
h.kv.store.set("weather", JSON.stringify(weather));
has(await page("/weather", "text/markdown"), "- [Air quality](https://crosbynews.com/air): Moderate (60), modeled\n", "/weather as Markdown: the fallback reading says modeled");
has(await page("/"), "The monitors are not reporting, so this number is a modeled estimate.", "/: the air explainer says the fallback reading is modeled");

// A weekend: the latest pollen count is Friday's, and the row says so. Weeds
// are the worst group in this count, though trees come first.
const pollen = JSON.parse(h.kv.store.get("pollen"));
h.kv.store.set("pollen", JSON.stringify({ ...pollen, countDate: "2026-11-06", groups: { ...pollen.groups, tree: { category: "None", count: 0 }, weed: { category: "Medium", count: 30 } } }));
has(await page("/weather", "text/markdown"), "- [Pollen](https://crosbynews.com/pollen): Medium (Friday's count)\n", "/weather as Markdown: the worst pollen group, and an older count names its day");
has(await page("/es/weather", "text/markdown"), "- [Polen](https://crosbynews.com/es/pollen): Medio (conteo del viernes)\n", "/es/weather as Markdown: an older pollen count names its day");
has(await page("/weather"), '<dt><a href="/pollen">Mold</a></dt><dd>Heavy<span class="note">Friday\'s count</span></dd>', "/weather: the count's day sits under the value");
h.kv.store.set("pollen", JSON.stringify(pollen));

// EPA's UV for tomorrow (the evening shows tomorrow's peak): 4 at noon, 5 at 1 PM.
weather.uv = { hourly: [{ date: "2026-11-11", hour: 12, value: 4 }, { date: "2026-11-11", hour: 13, value: 5 }, { date: "2026-11-11", hour: 14, value: 3 }] };
// A dry week: no period worded as rain or at 20% or more.
weather.periods = weather.periods.map((p) => ({ ...p, shortForecast: "Sunny", probabilityOfPrecipitation: { value: 10 } }));
h.kv.store.set("weather", JSON.stringify(weather));
const dryMd = await page("/weather", "text/markdown");
has(dryMd, "- [Peak UV tomorrow](https://crosbynews.com/uv): Moderate (5)\n", "/weather as Markdown: tomorrow's UV peak in the evening, linked to /uv");
has(await page("/weather"), '<dt><a href="/uv">Peak UV tomorrow</a></dt><dd>Moderate (5)</dd>', "/weather: the UV row links /uv");
// /uv from the same EPA rows: tomorrow's peak in the evening, its hours, and
// the EPA band for a 5 (3 to 7).
const uv = await page("/uv");
has(uv, '<span class="uv-num">5</span>', "/uv: the peak");
has(uv, '<p class="uv-sub">Peak tomorrow, Wednesday, Nov 11</p>', "/uv: whose peak it is");
has(uv, "<p>Protection needed. Seek shade during late morning through mid-afternoon.", "/uv: the EPA guidance for 3 to 7");
has(uv, '<li class="b-mod"><span>1 PM</span><span class="bar"><span style="width:100%"></span></span><span class="v"><strong>5</strong>Moderate</span></li>', "/uv: the 1 PM hour");
has(uv, '<li class="b-low"><span>2 PM</span><span class="bar"><span style="width:60%"></span></span><span class="v"><strong>3</strong>Moderate</span></li>'.replace("b-low", "b-mod"), "/uv: the 2 PM hour, scaled against the peak");
has(await page("/es/uv"), '<p class="uv-sub">Pico de mañana, miércoles 11 de nov</p>', "/es/uv: whose peak it is");
has(await page("/uv", "text/markdown"), "**Peak tomorrow, Wednesday, Nov 11: 5 (Moderate)**", "/uv as Markdown: the peak");
has(dryMd, "## Rain in the forecast\nNo rain in the forecast through Tuesday.\n", "/weather as Markdown: a dry forecast names the last day it covers");
has(await page("/es/weather"), '<p class="rain-none">No hay lluvia en el pronóstico hasta el martes.</p>', "/es/weather: a dry forecast names the last day it covers");

// EPA's hourly product down: the daily peak alone, and the page says the hours are missing.
weather.uv = { hourly: [], daily: { date: "2026-11-11", peak: 8 }, degraded: true };
h.kv.store.set("weather", JSON.stringify(weather));
const uvDaily = await page("/uv");
has(uvDaily, '<div class="uv-hero u-vhigh" data-nosnippet>', "/uv: a peak of 8 is very high");
has(uvDaily, "<p>Extra protection needed.", "/uv: the EPA guidance for 8 and up");
has(uvDaily, "The EPA&#39;s hour-by-hour forecast is not available right now".replace("&#39;", "'"), "/uv: no hours, said so");
weather.uv = null;
h.kv.store.set("weather", JSON.stringify(weather));
has(await page("/uv"), "The EPA's UV forecast is not available right now.", "/uv: no UV data, said so");
lacks(await page("/uv"), '<div class="uv-hero', "/uv: no panel without data");

// --- English on Spanish pages is marked lang="en" (WCAG 3.1.2). ---

has(await page("/es/weather"), '<p class="detail"><span lang="en">Showers and thunderstorms likely. Mostly cloudy, with a low around 60.', "/es/weather: NWS forecast prose is marked English");
has(await page("/es/news"), '<span lang="en">Garage fire next to home sending heavy smoke in Crosby-area neighborho', "/es/news: an English headline is marked");
has(await page("/es/calendar"), '<p class="cal-title"><span lang="en">NES Robotics Club</span></p>', "/es/calendar: an untranslated school title is marked");
has(await page("/es/mcp"), '<code>get_forecast</code> &mdash; <span lang="en">NWS forecast for Crosby, TX: the 7-day day/night forecast', "/es/mcp: tool descriptions are marked English");
eq(eventTitleHtml("Student Holiday - No School", "es"), '<span lang="en">Student Holiday - No School</span> (no hay clases)', "a hand-added Spanish note stays outside the English mark");
eq(eventTitleHtml("Last Day of School", "es"), "Último día de clases", "a title the dictionary translates is not marked");
eq(eventTitleHtml("Band & Choir", "en"), "Band &amp; Choir", "English pages: escaped, unmarked");
for (const p of ["/weather", "/news", "/calendar", "/mcp", "/"]) lacks(await page(p), '<span lang="en">', `${p}: an English page marks nothing`);

// Hourly lists start at the hour covering the clock. The fixture's clock is
// 10:15 PM CST Nov 10 and its hourly[0] is the 9-10 PM hour, already over
// (2026-12-01 audit, API-5).
{
  const api = JSON.parse(await page("/api/weather", "application/json"));
  eq([api.hourly[0].startTime, api.hourly.length], ["2026-11-10T22:00:00-06:00", 12], "/api/weather: hourly starts at the current hour, 12 periods");
  eq((await page("/hourly")).match(/<tbody>\s*<tr>\s*<td>([^<]*)<\/td>/)?.[1], "10 PM", "/hourly: the first row is the current hour");
  eq((await page("/es/hourly")).match(/<tbody>\s*<tr>\s*<td>([^<]*)<\/td>/)?.[1], "10 p.m.", "/es/hourly: the first row is the current hour");
  const md = await page("/hourly", "text/markdown");
  has(md, "(next 47 hours)", "/hourly markdown: counts the hours still to come");
  eq(md.match(/^\| (\d{1,2} [AP]M) \|/m)?.[1], "10 PM", "/hourly markdown: the first row is the current hour");
}

// The home "Feels like" row shows only 3° or more above the high, the rule
// feelsLikeF() applies elsewhere. The fixture's remaining hours today feel
// like 63° at most (2026-12-01 audit, UI-9).
for (const [high, shown] of [[63, false], [61, false], [60, true]]) {
  const hh = await createHarness();
  const w = JSON.parse(hh.kv.store.get("weather"));
  w.periods.find((p) => p.isDaytime).temperature = high;
  hh.kv.store.set("weather", JSON.stringify(w));
  const html = await (await hh.get("/", { headers: { accept: "text/html" } })).text();
  eq(html.includes('<span class="pk-label">Feels like</span><span class="pk-val">63°</span>'), shown, `/: high ${high}°, feels like 63°: row ${shown ? "shown" : "hidden"}`);
}

// TranStar, NHC and NWS English on Spanish pages (2026-12-01 audit, UI-8).
{
  const busy = await createHarness();
  const traffic = JSON.parse(busy.kv.store.get("traffic"));
  traffic.incidents = [{ location: "US-90 Eastbound at FM-2100", type: "Stall", status: "Verified", lanes: "Right Shoulder" }];
  busy.kv.store.set("traffic", JSON.stringify(traffic));
  const tropics = JSON.parse(busy.kv.store.get("tropics"));
  tropics.disturbances = [{ area: "Western Caribbean Sea", id: "AL96", chance48: 20, category48: "low", chance7: 60, category7: "medium" }];
  busy.kv.store.set("tropics", JSON.stringify(tropics));
  const get = async (path) => (await busy.get(path, { headers: { accept: "text/html" } })).text();
  const esTraffic = await get("/es/traffic");
  has(esTraffic, '<h3><span lang="en">US-90 Eastbound at FM-2100</span></h3>', "/es/traffic: an incident's location is marked English");
  has(esTraffic, 'Carriles afectados: <span lang="en">Right Shoulder</span>', "/es/traffic: an incident's lanes are marked English");
  has(esTraffic, '<li><strong><span lang="en">US-90 Westbound Connector Ramp To Ih 10 East/Ih 610 E Loop</span></strong><br><span class="cl-meta"><span lang="en">Closed nightly 9:00 PM to 5:00 AM through the morning of Saturday, November 14</span> &middot; Carriles afectados: <span lang="en">Total Closure</span></span></li>', "/es/traffic: a closure's road, schedule and lanes are marked English, the Spanish label is not");
  const esTropics = await get("/es/tropics");
  has(esTropics, '<h3><span lang="en">Western Caribbean Sea</span> <span class="dz-id">AL96</span></h3>', "/es/tropics: an NHC area name is marked English");
  has(await get("/es"), '<p class="tb-detail"><span lang="en">Western Caribbean Sea</span> (AL96): 60% en 7 días</p>', "/es: the home banner marks the area name and nothing else");
  for (const p of ["/traffic", "/tropics", "/"]) lacks(await get(p), '<span lang="en">', `${p} with an incident and a watched area: an English page marks nothing`);
}
const esAlerts = await page("/es/alerts");
has(esAlerts, '<h3><span lang="en">Tornado Warning</span> (Aviso de tornado)</h3>', "/es/alerts: the guide's NWS product name is marked English, its Spanish gloss is not");
has(esAlerts, '<h3><span lang="en">Heat Advisory / Excessive Heat Warning</span> (Advertencia de calor)</h3>', "/es/alerts: a two-product guide heading is marked English");
has(await page("/es/burn-ban"), 'alerta de bandera roja (<span lang="en">Red Flag Warning</span>) o una vigilancia de clima de incendios (<span lang="en">Fire Weather Watch</span>)', "/es/burn-ban: NWS product names in the checklist are marked English");
lacks(await page("/burn-ban"), '<span lang="en">', "/burn-ban: an English page marks nothing");

// --- A period's rain chance is rounded as NWS's own text rounds it. ---

{
  const fresh = await createHarness();
  const html = await (await fresh.get("/weather", { headers: { accept: "text/html" } })).text();
  has(html, "<p class=\"meta\">70% chance of rain, wind", "/weather: Tonight's 66% shows as 70%, as its forecast text says");
  lacks(html, "66% chance of rain", "/weather: the raw 66% is not printed");
  const api = await (await fresh.get("/api/weather")).json();
  eq(api.forecast?.[0]?.probabilityOfPrecipitation?.value, 66, "/api/weather keeps NWS's raw 66 for Tonight");
}

// --- Small accessibility items (2026-11-30 audit, UI-6). ---

has(await page("/hourly"), '<img src="/icons/', "/hourly: condition icons present");
lacks((await page("/hourly")).replace(/<img [^>]*alt=""[^>]*>/g, ""), "<img ", "/hourly: every icon beside its words has alt=\"\"");
has(await page("/es/pollen"), '<tr><th><span class="sr">Tipo</span></th><th>Bajo</th>', "/es/pollen: the scale's corner header has a hidden label");
{
  const m = await page("/methods");
  const labels = [...m.matchAll(/<nav class="link-row" aria-label="([^"]*)"/g)].map((x) => x[1]);
  eq(labels.length > 1 && new Set(labels).size === labels.length, true, `/methods: every link row has its own name (${labels.join(" | ")})`);
}
for (const p of ["/", "/es"]) {
  const home = await page(p);
  has(home, '<div class="hub-hero">', `${p}: the hero is a div`);
  lacks(home, '<section class="hub-hero"', `${p}: no heading-less section`);
}

// --- Scroll boxes take focus and say what they hold (WCAG 2.1.1). ---

has(await page("/weather"), '<div class="hourly" tabindex="0" role="region" aria-label="Next 12 hours">', "/weather: the hourly strip takes focus");
has(await page("/es/weather"), '<div class="hourly" tabindex="0" role="region" aria-label="Próximas 12 horas">', "/es/weather: the hourly strip takes focus");
has(await page("/air"), '<div class="scale-wrap" tabindex="0" role="region" aria-label="How to read the AQI">', "/air: the AQI scale takes focus");
has(await page("/es/uv"), '<div class="scale-wrap" tabindex="0" role="region" aria-label="Cómo leer el índice UV">', "/es/uv: the UV scale takes focus");
has(await page("/history"), '<div class="tbl-wrap" tabindex="0" role="region" aria-label="Warnings drawn around Crosby, by year">', "/history: the year table takes focus");

// --- RSS: each feed names its own address (atom:link rel="self"). ---

for (const feed of ["news.xml", "alerts.xml"]) {
  const xml = await page(`/${feed}`, "application/rss+xml");
  has(xml, '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">', `/${feed}: declares the Atom namespace`);
  has(xml, `<atom:link href="https://crosbynews.com/${feed}" rel="self" type="application/rss+xml"/>`, `/${feed}: self link`);
}

if (failures.length) {
  console.error(`Display checks failed (${failures.length}):\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log("Display OK: closures, air stamps, fishing notes and the water explanations read as the data says.");
