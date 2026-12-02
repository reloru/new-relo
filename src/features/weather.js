// The weather vertical slice: the NWS fetch that everything else hangs off,
// the cached-weather loader, the /weather page in both representations, the
// /api/weather shape, and the hotlinkable badge.
//
// fetchWeather() is the fan-out point — NWS forecast + hourly + alerts in
// parallel with the EPA UV, AirNow/Open-Meteo AQI, and nearby-ozone calls from
// features/air.js. The three non-NWS calls are failure-tolerant: each degrades
// to null rather than blocking the NWS refresh.

import { LAT, LON, KV_KEY, NWS_HEADERS, SITE } from "../config.js";
import { T, esPath, canonicalFor, hreflangTags, translateConditions, translatePeriodName,
         translateWind, translateDir, ES_NWS_NOTE, inEnglish } from "../i18n.js";
import { esc, iconUrl, fullTime, clockTime, clockStamp, hourLabel } from "../lib/format.js";
import { pop, feelsLikeRawF, feelsLikeF, currentHourly, nextHours, sunTimesForCtDate, periodPop } from "../lib/derived.js";
import { BASE_CSS } from "../assets/base-css.js";
import { alertsBanner, ALERT_BANNER_CSS } from "./alerts.js";
import { HOME_SCRIPT } from "../assets/client-scripts.js";
import { topbar, footer, weatherTabs, linkRow, scrollBox } from "../chrome.js";
import { JSONLD_SITE, sharedHead } from "../seo.js";
import { fetchUv, uvCurrent, uvPeakToday, uvPeakOn, uvFocusDate, uvCategory, ctDateStr, fetchAqi, fetchNearbyOzone,
         aqiCategory, aqiApiObject, uvAltSource, uvAttributionHtml, uvSourceInfo, uvForExport, applyCloudCover, skyCoverByHour } from "./air.js";
import { pollenCatLabel, pollenCatRank } from "./pollen.js";

export async function getJson(url) {
  const res = await fetch(url, { headers: NWS_HEADERS });
  if (!res.ok) {
    throw new Error(`NWS request failed: ${res.status} ${res.statusText} (${url})`);
  }
  return res.json();
}

// Pull the daily + hourly forecast and active alerts for Crosby, TX.
// `cron`: only the cron may spend OpenUV.io's daily quota (fetchUv).
export async function fetchWeather(env, { cron = false } = {}) {
  // 1. Resolve the point to its forecast endpoints.
  const points = await getJson(`https://api.weather.gov/points/${LAT},${LON}`);
  const { forecast: forecastUrl, forecastHourly: hourlyUrl } = points.properties;
  const place = points.properties.relativeLocation?.properties;

  // 2. Daily forecast, hourly forecast, active alerts, the EPA UV forecast,
  // and the air-quality index (AirNow measured, Open-Meteo modeled fallback)
  // are independent. UV and AQI are each failure-tolerant (null on error) so a
  // third-party hiccup can never block the NWS refresh.
  let [forecast, hourly, alertsData, uv, aqi, nearbyOzone] = await Promise.all([
    getJson(forecastUrl),
    getJson(hourlyUrl),
    getJson(`https://api.weather.gov/alerts/active?point=${LAT},${LON}`),
    fetchUv({ env, allowOpenUvFetch: cron }).catch((e) => {
      console.error("EPA UV fetch failed:", e && e.message);
      return null;
    }),
    fetchAqi(env).catch((e) => {
      console.error("AQI fetch failed:", e && e.message);
      return null;
    }),
    fetchNearbyOzone(env).catch((e) => {
      console.error("Nearby ozone monitor fetch failed:", e && e.message);
      return null;
    }),
  ]);
  // OpenUV.io's numbers are clear-sky; lower each hour for NWS's forecast sky
  // cover with OpenUV's own factors. Fetched only when OpenUV is the source.
  if (uv?.source === "openuv") {
    const grid = await getJson(points.properties.forecastGridData).catch((e) => {
      console.error("NWS sky cover fetch failed:", e && e.message);
      return null;
    });
    uv = applyCloudCover(uv, grid ? skyCoverByHour(grid) : null);
  }
  // Cross-reference monitor rides along with the AQI object (both are air
  // quality, and the /air card + /api/air read it there). Kept even when the
  // headline falls back to modeled — a real nearby monitor reading is useful.
  if (aqi && nearbyOzone) aqi.nearby = nearbyOzone;

  return {
    updated: new Date().toISOString(),
    place: place ? `${place.city}, ${place.state}` : "Crosby, TX",
    periods: forecast.properties.periods ?? [],
    // Keep 48 hours: the homepage shows the first 12, /hourly shows them all.
    hourly: (hourly.properties.periods ?? []).slice(0, 48),
    alerts: (alertsData.features ?? []).map((f) => f.properties),
    uv,
    aqi,
  };
}

// --- the /weather page ---------------------------------------------------------
//
// Laid out for the questions people bring: how warm is it, will it rain, what
// do the next few hours hold, is the air or the pollen bad. How each number is
// obtained is on /methods, not repeated beside it.

// A period goes under "Rain in the forecast" when NWS's own short forecast
// names precipitation, or its chance is 20% or more. The wording test comes
// first because NWS writes "Slight Chance Rain Showers" for periods it scores
// at 15 or 16%, which a cutoff alone would drop.
const WET_WORDS = /rain|shower|thunder|drizzle|sleet|snow|flurr|storm/i;
export const RAIN_POP_MIN = 20;
export const rainPeriods = (periods) => (periods ?? []).filter((p) => WET_WORDS.test(p.shortForecast || "") || pop(p) >= RAIN_POP_MIN);


// The next high and low. In the evening NWS has dropped today's daytime
// period, so the first daytime period is tomorrow's and is labelled so.
export function highLow(data) {
  const periods = data.periods ?? [];
  const day = periods.find((p) => p.isDaytime);
  const night = periods.find((p) => !p.isDaytime);
  return {
    high: day ? day.temperature : null,
    highTomorrow: day ? ctDateStr(Date.parse(day.startTime)) !== ctDateStr(Date.now()) : false,
    low: night ? night.temperature : null,
  };
}
function highLowParts(data, lang) {
  const { high, highTomorrow, low } = highLow(data);
  const h = high == null ? "" : highTomorrow ? T(lang, `High tomorrow ${high}°`, `Máx. mañana ${high}°`) : T(lang, `High ${high}°`, `Máx. ${high}°`);
  const l = low == null ? "" : T(lang, `Low ${low}°`, `Mín. ${low}°`);
  return (highTomorrow ? [l, h] : [h, l]).filter(Boolean);
}

const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
function noRainLine(periods, lang) {
  const last = periods[periods.length - 1];
  const en = String(last.name || "").replace(/ Night$/, " night");
  return T(lang, `No rain in the forecast through ${en}.`, `No hay lluvia en el pronóstico hasta el ${lowerFirst(translatePeriodName(last.name, lang))}.`);
}

// "Friday's count" when the latest pollen count is not today's (weekends and
// holidays carry the last weekday count), a date when it is over a week old.
function pollenCountNote(countDate, lang) {
  if (countDate === ctDateStr(Date.now())) return "";
  const at = `${countDate}T18:00:00Z`;
  const days = Math.round((Date.now() - Date.parse(at)) / 86400e3);
  const loc = lang === "es" ? "es-MX" : "en-US";
  if (days >= 0 && days <= 6) {
    const wd = new Date(at).toLocaleDateString(loc, { timeZone: "UTC", weekday: "long" });
    return T(lang, `${wd}'s count`, `conteo del ${wd}`);
  }
  const d = new Date(at).toLocaleDateString(loc, { timeZone: "UTC", month: "short", day: "numeric" });
  return T(lang, `count of ${d}`, `conteo del ${d}`);
}

// The sun, air and pollen rows: plain text values, with the page each one
// belongs to. UV is the day's forecast peak (tomorrow's once today's daytime
// period has gone), as on the front page. Rows without data are left out.
export function outdoorRows(data, pollen, lang) {
  const href = (p) => (lang === "es" ? esPath(p) : p);
  const rows = [];
  const today = ctDateStr(Date.now());
  const uvDate = uvFocusDate(data);
  const uv = uvPeakOn(data, uvDate);
  if (uv != null) rows.push({ label: uvDate === today ? T(lang, "Peak UV today", "UV máximo hoy") : T(lang, "Peak UV tomorrow", "UV máximo mañana"), href: href("/uv"), value: `${uvCategory(uv, lang)} (${uv})` });
  const aqi = data.aqi;
  if (aqi?.usAqi != null) {
    rows.push({ label: T(lang, "Air quality", "Calidad del aire"), href: href("/air"), value: `${aqiCategory(aqi.usAqi, lang)} (${aqi.usAqi})${aqi.measured ? "" : `, ${T(lang, "modeled", "modelado")}`}` });
  }
  if (pollen?.countDate && pollen.groups) {
    const note = pollenCountNote(pollen.countDate, lang) || undefined;
    const worst = ["tree", "weed", "grass"].map((k) => pollen.groups[k]).filter(Boolean)
      .reduce((a, b) => (!a || pollenCatRank(b.category) > pollenCatRank(a.category) ? b : a), null);
    if (worst) rows.push({ label: T(lang, "Pollen", "Polen"), href: href("/pollen"), value: pollenCatLabel(worst.category, lang), note });
    if (pollen.groups.mold) rows.push({ label: T(lang, "Mold", "Moho"), href: href("/pollen"), value: pollenCatLabel(pollen.groups.mold.category, lang), note });
  }
  const sun = sunTimesForCtDate(Date.now());
  if (sun) {
    rows.push({ label: T(lang, "Sunrise", "Amanecer"), value: clockTime(sun.sunrise, lang) });
    rows.push({ label: T(lang, "Sunset", "Atardecer"), value: clockTime(sun.sunset, lang) });
  }
  return rows;
}

// Feels-like earns its own row in the hourly strip only when some hour in it
// feels at least 3° off the air temperature (the same rule as the front page);
// otherwise the row would repeat the temperatures above it.
const stripNeedsFeels = (hours) => hours.some((h) => feelsLikeF(h) != null);

export function renderHero(data, lang) {
  const now = currentHourly(data);
  const lead = data.periods?.[0];
  const h1 = `<h1 class="hero-h1">${T(lang, `${esc(data.place)} Weather`, `Clima en ${esc(data.place)}`)}</h1>`;
  // Degenerate NWS response (zero hourly periods): no panel, but the page
  // keeps its single <h1>.
  if (!now) return h1;
  const feels = feelsLikeRawF(now);
  const hl = highLowParts(data, lang);
  return `
    <section class="hero">
      <div class="hero-head">
        ${h1}
        ${data.updated ? `<p class="hero-upd">${T(lang, "Updated", "Actualizado")} ${clockStamp(data.updated, lang)}</p>` : ""}
      </div>
      <div class="hero-body">
        ${now.icon ? `<img class="hero-icon" src="${iconUrl(now.icon, "large")}" alt="${esc(translateConditions(now.shortForecast, lang))}" width="96" height="96" fetchpriority="high">` : ""}
        <p class="hero-temp">${esc(now.temperature)}&deg;<span>${esc(now.temperatureUnit)}</span></p>
        <div class="hero-side">
          <p class="hero-cond">${esc(translateConditions(now.shortForecast, lang))}</p>
          ${feels != null ? `<p class="hero-line">${T(lang, "Feels like", "Sensación térmica de")} ${esc(feels)}&deg;</p>` : ""}
          ${hl.length ? `<p class="hero-line">${hl.map((x) => `<span class="hl">${esc(x)}</span>`).join(" ")}</p>` : ""}
        </div>
      </div>
    </section>
    ${lead ? `<p class="lead"><strong>${esc(translatePeriodName(lead.name, lang))}.</strong> ${inEnglish(lang, esc(lead.detailedForecast))}</p>` : ""}`;
}

export function renderRainOutlook(periods, lang) {
  if (!periods?.length) return "";
  const wet = rainPeriods(periods);
  const body = wet.length
    ? `<ul class="rain-list">${wet
        .map((p) => `<li${periodPop(p) >= 50 ? ' class="likely"' : ""}><span class="rl-when">${esc(translatePeriodName(p.name, lang))}</span><span class="rl-pop">${periodPop(p) ? `${periodPop(p)}%` : ""}</span><span class="rl-what">${esc(translateConditions(p.shortForecast, lang))}</span></li>`)
        .join("")}</ul>`
    : `<p class="rain-none">${esc(noRainLine(periods, lang))}</p>`;
  return `<section class="card rain-fc">
    <h2>${T(lang, "Rain in the forecast", "Lluvia en el pronóstico")}</h2>
    ${body}
  </section>`;
}

export function renderHourly(hours, lang) {
  if (!hours?.length) return "";
  const feelsRow = stripNeedsFeels(hours);
  const cells = hours
    .map((h) => {
      const fl = feelsLikeRawF(h);
      return `
      <div class="hour">
        <span class="hour-time">${esc(hourLabel(h.startTime, lang))}</span>
        ${h.icon ? `<img src="${iconUrl(h.icon, "small")}" alt="${esc(translateConditions(h.shortForecast, lang))}" width="44" height="44" loading="lazy">` : ""}
        <span class="hour-temp">${esc(h.temperature)}&deg;</span>
        ${feelsRow ? `<span class="hour-feels">${fl != null ? `${T(lang, "Feels", "Sens.")} ${esc(fl)}&deg;` : "&nbsp;"}</span>` : ""}
        <span class="hour-pop${pop(h) >= 30 ? " wet" : ""}"><span aria-hidden="true">&#128167;</span><span class="sr">${T(lang, "Chance of rain", "Probabilidad de lluvia")} </span>${pop(h)}%</span>
      </div>`;
    })
    .join("");
  return `<section class="card">
    <h2>${T(lang, "Next 12 hours", "Próximas 12 horas")}</h2>
    ${scrollBox(T(lang, "Next 12 hours", "Próximas 12 horas"), "hourly")}${cells}</div>
    <p class="card-link"><a href="${lang === "es" ? "/es/hourly" : "/hourly"}">${T(lang, "The next two days, hour by hour", "Los próximos dos días, hora por hora")}</a></p>
  </section>`;
}

export function renderOutdoors(data, pollen, lang) {
  const rows = outdoorRows(data, pollen, lang);
  if (!rows.length) return "";
  return `<section class="card">
    <h2>${T(lang, "Sun, air and pollen", "Sol, aire y polen")}</h2>
    <dl class="facts">
${rows.map((r) => `      <div><dt>${r.href ? `<a href="${r.href}">${esc(r.label)}</a>` : esc(r.label)}</dt><dd>${esc(r.value)}${r.note ? `<span class="note">${esc(r.note)}</span>` : ""}</dd></div>`).join("\n")}
    </dl>
  </section>`;
}

export function renderDaily(periods, lang) {
  if (!periods.length) return `<p class="none">${T(lang, "No forecast available.", "Pronóstico no disponible.")}</p>`;
  const cards = periods
    .map(
      (p) => `
      <article class="period ${p.isDaytime ? "day" : "night"}">
        <div class="period-head">
          <h3>${esc(translatePeriodName(p.name, lang))}</h3>
          ${p.icon ? `<img src="${iconUrl(p.icon, "medium")}" alt="${esc(translateConditions(p.shortForecast, lang))}" width="52" height="52" loading="lazy">` : ""}
        </div>
        <p class="temp">${p.isDaytime ? T(lang, "High", "Máx.") : T(lang, "Low", "Mín.")} ${esc(p.temperature)}&deg;${esc(p.temperatureUnit)}</p>
        <p class="short">${esc(translateConditions(p.shortForecast, lang))}</p>
        <p class="meta">${periodPop(p) ? `${periodPop(p)}% ${T(lang, "chance of rain", "de probabilidad de lluvia")}, ` : ""}${T(lang, periodPop(p) ? "wind" : "Wind", periodPop(p) ? "viento" : "Viento")} ${esc(translateWind(p.windSpeed, lang))} ${esc(translateDir(p.windDirection, lang))}</p>
        <p class="detail">${inEnglish(lang, esc(p.detailedForecast))}</p>
      </article>`
    )
    .join("");
  return `<section class="daily-sec">
    <h2>${T(lang, "Seven-day forecast", "Pronóstico de siete días")}</h2>
    <div class="periods">${cards}</div>
  </section>`;
}

const WEATHER_TITLE = ["Crosby, TX Weather Forecast", "Pronóstico del clima de Crosby, TX"];
const WEATHER_DESC = [
  "Crosby, Texas weather from the National Weather Service: the temperature now, when rain is expected, the next 12 hours and the seven-day forecast.",
  "El clima de Crosby, Texas, del Servicio Meteorológico Nacional: la temperatura ahora, cuándo se espera lluvia, las próximas 12 horas y los siete días.",
];

export function renderHtml(data, lang, burnban, pollen) {
  const title = T(lang, ...WEATHER_TITLE);
  const desc = T(lang, ...WEATHER_DESC);
  const href = (p) => (lang === "es" ? esPath(p) : p);
  return `<!DOCTYPE html>
<html lang="${T(lang, "en", "es-MX")}">
<head>
<meta charset="utf-8">
<title>${esc(title)} &mdash; crosbynews.com</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${canonicalFor("/weather", lang)}">
${sharedHead(lang)}
<link rel="canonical" href="${canonicalFor("/weather", lang)}">
${hreflangTags("/weather")}
${JSONLD_SITE}
<style>${BASE_CSS}
  ${ALERT_BANNER_CSS}
  .hero { background:linear-gradient(135deg,var(--blue),var(--btn)); color:#fff; border-radius:16px; padding:1rem 1.2rem 1.1rem; margin-top:0.5rem; }
  .hero-head { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:baseline; gap:0.1rem 1rem; }
  .hero-h1 { margin:0; font-size:1.05rem; font-weight:700; letter-spacing:0.01em; }
  .hero-upd { margin:0; font-size:0.85rem; }
  .hero-body { display:flex; flex-wrap:wrap; align-items:center; gap:0.5rem 1rem; margin-top:0.6rem; }
  .hero-icon { border-radius:12px; background:rgba(255,255,255,0.12); flex:none; width:72px; height:72px; }
  .hero-temp { margin:0; font-size:3.4rem; font-weight:800; line-height:1; flex:none; }
  .hero-temp span { font-size:1.2rem; font-weight:600; vertical-align:super; }
  .hero-side { flex:1 1 12rem; min-width:0; }
  .hero-cond { margin:0; font-size:1.15rem; font-weight:700; line-height:1.25; }
  .hero-line { margin:0.15rem 0 0; font-size:0.95rem; }
  .hero-line .hl { white-space:nowrap; margin-right:0.7rem; }
  .lead { margin:0.8rem 0 0; color:var(--muted); }

  .card { background:var(--card); border-radius:12px; padding:0.8rem 1rem; margin-top:1rem; box-shadow:0 1px 3px rgba(0,0,0,0.07); }
  .card h2 { margin:0 0 0.6rem; }
  .card-link { margin:0.5rem 0 0; font-size:0.92rem; }

  .rain-list { list-style:none; margin:0; padding:0; }
  .rain-list li { display:grid; grid-template-columns:minmax(7.5rem,max-content) 3.2rem 1fr; gap:0.1rem 0.6rem; align-items:baseline; padding:0.4rem 0; border-top:1px solid var(--line); }
  .rain-list li:first-child { border-top:none; padding-top:0; }
  .rl-when { font-weight:700; }
  .rl-pop { font-weight:700; color:var(--link); text-align:right; }
  .rain-list li.likely .rl-pop { font-size:1.05rem; }
  .rain-none { margin:0; font-weight:600; }
  @media (max-width:520px) {
    .rain-list li { grid-template-columns:1fr auto; }
    .rl-what { grid-column:1 / -1; color:var(--muted); font-size:0.9rem; }
  }

  .hourly { position:relative; display:flex; gap:0.4rem; overflow-x:auto; padding-bottom:0.3rem; }
  .hour { flex:0 0 auto; width:64px; display:flex; flex-direction:column; align-items:center; gap:0.15rem; text-align:center; }
  .hour-time { font-size:0.8rem; color:var(--muted); }
  .hour-temp { font-weight:700; }
  .hour-feels { font-size:0.75rem; color:var(--muted); white-space:nowrap; }
  .hour-pop { font-size:0.75rem; color:var(--muted); white-space:nowrap; }
  .hour-pop.wet { color:var(--link); font-weight:700; }

  .facts { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr)); gap:0 1.5rem; margin:0; }
  .facts div { display:flex; justify-content:space-between; gap:1rem; padding:0.4rem 0; border-top:1px solid var(--line); }
  .facts dt { color:var(--muted); }
  .facts dd { margin:0; font-weight:700; text-align:right; }
  .facts dd .note { display:block; font-size:0.78rem; font-weight:400; color:var(--muted); }

  .periods { display:grid; gap:0.75rem; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); }
  .period { background:var(--card); border-radius:12px; padding:0.85rem 1rem; box-shadow:0 1px 3px rgba(0,0,0,0.07); }
  .period.night { background:color-mix(in srgb,var(--card) 92%, var(--blue)); }
  .period-head { display:flex; justify-content:space-between; align-items:center; gap:0.5rem; }
  .period-head h3 { margin:0; font-size:1.02rem; }
  .period .temp { margin:0.2rem 0; font-size:1.5rem; font-weight:800; color:var(--accent); }
  .period .short { margin:0.2rem 0; font-weight:600; }
  .period .meta { margin:0.2rem 0; font-size:0.82rem; color:var(--muted); }
  .period .detail { margin:0.5rem 0 0; font-size:0.9rem; }

</style>
</head>
<body>
${topbar("/weather", lang)}
<main id="main">
  ${weatherTabs("/weather", lang)}
  <div data-nosnippet>
  ${alertsBanner(data.alerts ?? [], lang)}
  ${renderHero(data, lang)}
  </div>
  ${lang === "es" ? `<p class="lead nws-note">${ES_NWS_NOTE}</p>` : ""}
  <div data-nosnippet>
  ${renderRainOutlook(data.periods ?? [], lang)}
  ${renderHourly(nextHours(data), lang)}
  ${renderOutdoors(data, pollen, lang)}
  ${renderDaily(data.periods ?? [], lang)}
  </div>
  ${linkRow(lang, [{ path: "/radar", label: "Radar" }, { path: "/rain", label: T(lang, "Rain totals", "Totales de lluvia") }, { path: "/water", label: T(lang, "Water levels", "Niveles de agua") }, { path: "/methods", hash: "#weather", label: T(lang, "How these numbers are made", "Cómo se obtienen estas cifras") }])}
  ${burnban?.status === "Yes" ? `<p class="lead"><span aria-hidden="true">&#128293;</span> ${T(lang, "A burn ban is in effect for Harris County.", "Hay una prohibición de quemas vigente en el condado de Harris.")} <a href="${href("/burn-ban")}">${T(lang, "What the ban covers", "Qué abarca la prohibición")}</a></p>` : ""}
</main>
${footer({ page: "/weather", lang, source: T(lang, `Data from the U.S. National Weather Service (<a href="https://weather.gov">weather.gov</a>).`, `Datos del Servicio Meteorológico Nacional de EE. UU. (<a href="https://weather.gov">weather.gov</a>).`) + (uvAltSource(data) ? ` ${uvAttributionHtml(lang, uvAltSource(data))}` : ""), data })}
<script>${HOME_SCRIPT}</script>
</body>
</html>`;
}

// Markdown rendering of the same data, served when an agent sends
// `Accept: text/markdown` (or ?format=md).
export function renderMarkdown(data, lang, burnban, pollen) {
  const cell = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\s*\n\s*/g, " ");
  const now = currentHourly(data);
  const lead = data.periods?.[0];
  const out = [];
  out.push(`# ${T(lang, `${data.place || "Crosby, TX"} Weather`, `Clima en ${data.place || "Crosby, TX"}`)}`, "");
  out.push(`_${T(lang, "Updated", "Actualizado")} ${fullTime(data.updated, lang)} CT. ${T(lang, "Source: U.S. National Weather Service (weather.gov).", "Fuente: Servicio Meteorológico Nacional de EE. UU. (weather.gov).")}_`, "");
  if (lang === "es") out.push("_Las condiciones se traducen al español; las descripciones detalladas y las alertas se muestran en inglés oficial del NWS._", "");
  if (burnban?.status === "Yes") out.push(`**${T(lang, "Harris County burn ban in effect.", "Prohibición de quemas vigente en el condado de Harris.")}** [${T(lang, "What the ban covers", "Qué abarca la prohibición")}](${canonicalFor("/burn-ban", lang)})`, "");

  if (now) {
    const feels = feelsLikeRawF(now);
    const hl = highLowParts(data, lang).map((x, i) => (i ? lowerFirst(x) : x)).join(", ");
    out.push(T(lang, "## Now", "## Ahora"));
    out.push(`**${now.temperature}°${now.temperatureUnit}**, ${translateConditions(now.shortForecast, lang)}.${feels != null ? ` ${T(lang, "Feels like", "Sensación térmica de")} ${feels}°.` : ""}${hl ? ` ${hl}.` : ""}`, "");
  }
  if (lead) out.push(`**${translatePeriodName(lead.name, lang)}:** ${lead.detailedForecast}`, "");

  const periods = data.periods ?? [];
  if (periods.length) {
    out.push(T(lang, "## Rain in the forecast", "## Lluvia en el pronóstico"));
    const wet = rainPeriods(periods);
    if (wet.length) for (const p of wet) out.push(`- ${translatePeriodName(p.name, lang)}: ${periodPop(p) ? `${periodPop(p)}%, ` : ""}${translateConditions(p.shortForecast, lang)}`);
    else out.push(noRainLine(periods, lang));
    out.push("");
  }

  out.push(T(lang, "## Active alerts", "## Alertas activas"));
  const alerts = data.alerts ?? [];
  if (alerts.length) {
    for (const a of alerts) {
      out.push(`- **${a.event}**${a.headline ? `: ${a.headline}` : ""}${a.expires ? ` (${T(lang, "until", "hasta")} ${fullTime(a.expires, lang)} CT)` : ""}`);
      if (a.instruction) out.push(`  - ${T(lang, "What to do:", "Qué hacer:")} ${cell(a.instruction)}`);
    }
    out.push("", `${T(lang, "Full official text:", "Texto oficial completo:")} ${canonicalFor("/alerts", lang)}`);
  } else {
    out.push(T(lang, "None.", "Ninguna."));
  }
  out.push("");

  const hours = nextHours(data);
  if (hours.length) {
    const feelsCol = stripNeedsFeels(hours);
    out.push(
      T(lang, "## Next 12 hours", "## Próximas 12 horas"),
      feelsCol ? T(lang, "| Time | Temp | Feels | Conditions | Rain |", "| Hora | Temp | Sensación | Condiciones | Lluvia |") : T(lang, "| Time | Temp | Conditions | Rain |", "| Hora | Temp | Condiciones | Lluvia |"),
      feelsCol ? "| --- | --- | --- | --- | --- |" : "| --- | --- | --- | --- |",
    );
    for (const h of hours) {
      const fl = feelsLikeRawF(h);
      out.push(`| ${cell(hourLabel(h.startTime, lang))} | ${h.temperature}°${h.temperatureUnit} |${feelsCol ? ` ${fl != null ? `${fl}°` : "–"} |` : ""} ${cell(translateConditions(h.shortForecast, lang))} | ${pop(h)}% |`);
    }
    out.push("", `${T(lang, "The next two days, hour by hour:", "Los próximos dos días, hora por hora:")} ${canonicalFor("/hourly", lang)}`, "");
  }

  const rows = outdoorRows(data, pollen, lang);
  if (rows.length) {
    out.push(T(lang, "## Sun, air and pollen", "## Sol, aire y polen"));
    for (const r of rows) out.push(`- ${r.href ? `[${r.label}](${SITE}${r.href})` : r.label}: ${r.value}${r.note ? ` (${r.note})` : ""}`);
    out.push("");
  }

  out.push(T(lang, "## Seven-day forecast", "## Pronóstico de siete días"));
  for (const p of periods) {
    out.push(`### ${translatePeriodName(p.name, lang)}`);
    out.push(`${p.isDaytime ? T(lang, "High", "Máx.") : T(lang, "Low", "Mín.")} ${p.temperature}°${p.temperatureUnit}, ${translateConditions(p.shortForecast, lang)}. ${[T(lang, "Wind", "Viento"), translateWind(p.windSpeed, lang), translateDir(p.windDirection, lang)].filter(Boolean).join(" ")}.${periodPop(p) ? ` ${periodPop(p)}% ${T(lang, "chance of rain.", "de probabilidad de lluvia.")}` : ""}`, "");
    out.push(p.detailedForecast, "");
  }

  out.push("---", `${T(lang, "Where these numbers come from", "De dónde vienen estas cifras")}: ${canonicalFor("/methods", lang)}#weather · [crosbynews.com](${canonicalFor("/", lang)})`);
  return out.join("\n");
}

// Shared loader: cached weather, refreshing on a missing or stale-shaped entry.
export async function loadWeather(env) {
  let cache = "hit";
  let data = null;
  try {
    data = await env.WEATHER.get(KV_KEY, "json");
  } catch (e) {
    // Corrupt / non-JSON value in KV: treat as a miss and refetch below, the
    // same self-heal path as a stale-shaped entry. Writers always
    // JSON.stringify, so this is largely theoretical.
    console.error("KV weather parse failed:", e && e.stack);
  }
  if (!data || !Array.isArray(data.hourly)) {
    data = await fetchWeather(env);
    try {
      await env.WEATHER.put(KV_KEY, JSON.stringify(data));
      cache = "miss-warmed";
    } catch (e) {
      console.error("KV warm failed:", e && e.stack);
      cache = "miss-warmfail";
    }
  }
  return { data, cache };
}

// JSON shape served at /api/weather. `feelsLike` (heat index / wind chill)
// and `sun` (sunrise/sunset) are computed in-Worker, not NWS fields — added
// alongside the NWS data rather than replacing it, so they're additive and
// clearly derived.
export function apiWeather(data) {
  const withFeels = (h) => ({ ...h, feelsLike: feelsLikeRawF(h) });
  const sun = sunTimesForCtDate(Date.now());
  return {
    location: data.place || "Crosby, TX",
    coordinates: { lat: LAT, lon: LON },
    source: "U.S. National Weather Service (api.weather.gov)",
    updated: data.updated ?? null,
    sun: sun ? { sunrise: new Date(sun.sunrise).toISOString(), sunset: new Date(sun.sunset).toISOString() } : null,
    // UV is EPA-sourced (not NWS), or uvindexapi.com's while EPA's hourly
    // product is down, so it's a separate object labeled with its source (and,
    // for uvindexapi.com, the attribution and licence its terms require), not
    // folded into `current`. Null when no UV forecast is stored for today.
    uv: (() => {
      if (uvAltSource(data) === "openuv") return { current: null, currentCategory: null, peakToday: null, peakCategory: null, ...uvSourceInfo(data) };
      const shown = uvForExport(data);
      const cur = uvCurrent(shown), peak = uvPeakToday(shown);
      return cur != null || peak != null
        ? { current: cur, currentCategory: uvCategory(cur), peakToday: peak, peakCategory: uvCategory(peak), ...uvSourceInfo(data) }
        : null;
    })(),
    // Air quality: MEASURED (EPA/AirNow monitors, `measured: true`) for the
    // Houston-Galveston-Brazoria reporting area that includes Crosby, or MODELED
    // (Open-Meteo, `measured: false`) as the fallback when AirNow isn't
    // reporting. Either way it's regional/estimated (no monitor in Crosby
    // itself), never a Crosby-pinpoint official reading. Null when both failed.
    airQuality: aqiApiObject(data.aqi),
    current: currentHourly(data) ? withFeels(currentHourly(data)) : null,
    hourly: nextHours(data, 12).map(withFeels),
    forecast: data.periods ?? [],
    alerts: data.alerts ?? [],
  };
}

// /badge.svg — a small, hotlinkable live-weather badge other local sites can
// embed with a plain <img>. Hand-built SVG string in the brand style (the
// favicon's sun-and-cloud at left), system fonts only (an <img> context can't
// fetch webfonts anyway). Text rows use tspan flow so variable-width values
// (temp, condition) never need manual collision math; the condition is
// truncated to fit the card. Pass `data` = null to render the neutral
// "unavailable" badge (no alert flag — we don't know, so we don't claim).
// English-only like the other non-page endpoints.
export function badgeSvg(data) {
  const cur = data ? currentHourly(data) : null;
  const temp = typeof cur?.temperature === "number" ? `${cur.temperature}°${cur.temperatureUnit || "F"}` : "–";
  const feels = feelsLikeF(cur);
  let cond = cur?.shortForecast || "Data unavailable";
  if (cond.length > 20) cond = cond.slice(0, 19).trimEnd() + "…";
  const alerts = (data?.alerts ?? []).length;
  // Top-right status flag: end-anchored text (no pill rect, so no width math).
  // "No alerts" is worth stating — same philosophy as the hub's status card.
  const flag = !data
    ? ""
    : alerts
      ? `<text x="288" y="24" text-anchor="end" font-size="12" font-weight="800" fill="#ffa294">&#9888; ${alerts} ALERT${alerts === 1 ? "" : "S"}</text>`
      : `<text x="288" y="24" text-anchor="end" font-size="11" font-weight="700" fill="#7fd39b">&#10004; NO ALERTS</text>`;
  const title = data
    ? `Crosby, TX weather: ${temp} ${cur?.shortForecast || "unavailable"}${feels != null ? `, feels like ${feels}°` : ""}${alerts ? ` — ${alerts} active alert${alerts === 1 ? "" : "s"}` : " — no active alerts"} — crosbynews.com`
    : "Crosby, TX weather — data not available right now — crosbynews.com";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80" viewBox="0 0 300 80" role="img" aria-labelledby="bt">
<title id="bt">${esc(title)}</title>
<rect width="300" height="80" rx="12" fill="#0b3d61"/>
<circle cx="30" cy="34" r="12" fill="#f5b301"/>
<ellipse cx="39" cy="43" rx="16" ry="9" fill="#dfe7ee"/>
<g font-family="system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<text x="64" y="24" font-size="11" font-weight="700" letter-spacing="1.5" fill="#9fc1d9">CROSBY, TX</text>
<text x="64" y="52"><tspan font-size="25" font-weight="800" fill="#ffffff">${esc(temp)}</tspan><tspan dx="8" font-size="13" fill="#dfe7ee">${esc(cond)}</tspan></text>
<text x="64" y="70" font-size="11" fill="#9fc1d9">${feels != null ? esc(`Feels like ${feels}° · `) : ""}crosbynews.com</text>
${flag}
</g>
</svg>
`;
}
