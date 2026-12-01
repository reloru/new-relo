// Rain measured at the USGS weather station on the Lake Houston dam (site
// 08072000), about 5 miles west of Crosby: the site's measured-rain record.
//
// USGS publishes rain as the amount that fell in each 15-minute interval
// ("decumulated"), provisional until reviewed. The cron files every interval
// in D1 (`rain_readings`, written by recordRain() in src/record.js); every
// total on the page is a sum of those amounts taken at request time, and a day
// missing intervals is marked, so a gap in the feed never reads as a dry day.
// The history before the cron began was loaded by scripts/backfill-rain.mjs.

import { T, canonicalFor, hreflangTags, esPath } from "../i18n.js";
import { esc, fmt, dateStamp } from "../lib/format.js";
import { BASE_CSS } from "../assets/base-css.js";
import { topbar, footer, weatherTabs, linkRow, scrollBox } from "../chrome.js";
import { JSONLD_SITE, sharedHead } from "../seo.js";
import { SITE, TZ } from "../config.js";
import { pageFor } from "../registry.js";
import { rainDay } from "../record.js";
import { fetchUsgsOgc } from "./fishing.js";

export const RAIN_STATION = "08072000";
// The station's primary precipitation series ("Weather Station"); a second
// series began 2026-07-13 and is not used.
export const RAIN_SERIES = "c6f1f52bc09c4f81b4a3f99122eff49c";
export const RAIN_STATION_URL = "https://waterdata.usgs.gov/monitoring-location/USGS-08072000/";
const PATH = "/rain";
const MAX_PAGES = 20;
// A 15-minute amount above this is a sensor error, not rain: the station's
// provisional feed carries a 1,310.7 in reading on 2026-05-27. It is left out,
// so its day shows as incomplete rather than absurd.
export const RAIN_MAX_15MIN = 8;

// Every 15-minute reading between two instants, following the API's `next`
// links. Returns [{ at, inches, approval }] with null amounts left out.
export async function fetchRainReadings(env, startIso, endIso) {
  // An empty or backwards window costs a request and returns nothing.
  if (!(Date.parse(endIso) > Date.parse(startIso))) return [];
  let url =
    `https://api.waterdata.usgs.gov/ogcapi/v0/collections/continuous/items?monitoring_location_id=USGS-${RAIN_STATION}` +
    `&parameter_code=00045&time_series_id=${RAIN_SERIES}&datetime=${encodeURIComponent(`${startIso}/${endIso}`)}&f=json&limit=10000`;
  const out = [];
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const d = await (await fetchUsgsOgc(url, env)).json();
    for (const f of d.features || []) {
      const p = f?.properties || {};
      const at = Date.parse(p.time || "");
      const v = p.value === null || p.value === undefined || p.value === "" ? NaN : Number(p.value);
      if (!Number.isFinite(at) || !Number.isFinite(v) || v < 0 || v > RAIN_MAX_15MIN) continue;
      out.push({ at: new Date(at).toISOString(), inches: v, approval: p.approval_status ?? null });
    }
    url = (d.links || []).find((l) => l.rel === "next")?.href || null;
  }
  return out;
}

// How many 15-minute readings a whole Central day holds: 96, except the
// spring-forward Sunday (92) and the fall-back Sunday (100), under the US rule
// in force since 2007 (second Sunday of March, first Sunday of November).
export function expectedReadings(day) {
  const [y, m, d] = day.split("-").map(Number);
  const sunday = (month, nth) => {
    const first = new Date(Date.UTC(y, month - 1, 1)).getUTCDay();
    return 1 + ((7 - first) % 7) + 7 * (nth - 1);
  };
  if (m === 3 && d === sunday(3, 2)) return 92;
  if (m === 11 && d === sunday(11, 1)) return 100;
  return 96;
}

const rows = (db, sql, ...args) => db.prepare(sql).bind(...args).all().then((r) => r.results || []);
const DAILY = `SELECT day, SUM(inches) AS total, COUNT(*) AS n, MAX(inches) AS peak FROM rain_readings WHERE station = ? GROUP BY day`;

// YYYY-MM-DD arithmetic on calendar days.
export const addDays = (day, k) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + k, 12)).toISOString().slice(0, 10);
};
// The instant Central midnight opens `day`. Under daylight time that is 05:00
// UTC; under standard time 05:00 UTC is still 11 PM the day before, and
// midnight is an hour later.
export function ctMidnight(day) {
  const [y, m, d] = day.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d, 5);
  return new Date(t).toLocaleDateString("en-CA", { timeZone: TZ }) === day ? t : t + 3600e3;
}

export async function loadRain(env) {
  if (!env.DB) throw new Error("the rain record is not available");
  const s = RAIN_STATION;
  const [latest, daily, months, wettest, since] = await Promise.all([
    rows(env.DB, "SELECT at FROM rain_readings WHERE station = ? ORDER BY at DESC LIMIT 1", s),
    rows(env.DB, `${DAILY} ORDER BY day DESC LIMIT 31`, s),
    rows(env.DB, `WITH d AS (${DAILY}) SELECT substr(day, 1, 7) AS month, SUM(total) AS total, SUM(total >= 0.01) AS rainDays, MAX(total) AS wettest, COUNT(*) AS days, GROUP_CONCAT(day || ':' || n) AS counts FROM d GROUP BY month ORDER BY month DESC`, s),
    rows(env.DB, `${DAILY} ORDER BY total DESC, day DESC LIMIT 10`, s),
    rows(env.DB, "SELECT MIN(day) AS first FROM rain_readings WHERE station = ?", s),
  ]);
  const last = latest[0]?.at ?? null;
  let window = { hour: null, day: null, today: null, todayDay: null };
  const todayDay = last ? rainDay(last) : null;
  if (last) {
    const t = Date.parse(last);
    const [h, d, td] = await Promise.all([
      rows(env.DB, "SELECT SUM(inches) AS s, COUNT(*) AS n, SUM(approval IS NULL OR approval <> 'Approved') AS prov FROM rain_readings WHERE station = ? AND at > ? AND at <= ?", s, new Date(t - 3600e3).toISOString(), last),
      rows(env.DB, "SELECT SUM(inches) AS s, COUNT(*) AS n, SUM(approval IS NULL OR approval <> 'Approved') AS prov FROM rain_readings WHERE station = ? AND at > ? AND at <= ?", s, new Date(t - 86400e3).toISOString(), last),
      // Today by instant range, which the primary key (station, at) serves.
      // `day = ?` made D1 read the whole table on every request (2026-11-30
      // audit, PERF-1). The reading stamped midnight closes the day before
      // (rainDay()), so the range opens just after it.
      rows(env.DB, "SELECT SUM(inches) AS s, COUNT(*) AS n, SUM(approval IS NULL OR approval <> 'Approved') AS prov FROM rain_readings WHERE station = ? AND at > ? AND at <= ?", s, new Date(ctMidnight(todayDay)).toISOString(), last),
    ]);
    window = { hour: h[0], day: d[0], today: td[0], todayDay };
  }
  // Readings each day should hold. The latest reading's day is still going:
  // it should hold one per 15 minutes from midnight to that reading, so a day
  // in progress is not marked incomplete for the hours still to come.
  const todayExpected = last ? Math.round((Date.parse(last) - ctMidnight(todayDay)) / 900e3) : 0;
  const expectedFor = (day) => (day === todayDay ? todayExpected : expectedReadings(day));
  const incomplete = (day, n) => n < expectedFor(day);
  // Every recorded day's reading count, from the month query.
  const counts = new Map();
  for (const m of months) for (const x of String(m.counts || "").split(",").filter(Boolean)) { const [day, n] = x.split(":"); counts.set(day, Number(n)); }
  const span = (from, to) => {
    let n = 0, expected = 0;
    for (let day = from; day <= to; day = addDays(day, 1)) { n += counts.get(day) || 0; expected += expectedFor(day); }
    return { n, expected, incomplete: n < expected };
  };
  let totals = null;
  if (last) {
    const byDay = new Map(daily.map((r) => [r.day, r]));
    const week = Array.from({ length: 7 }, (_, i) => addDays(todayDay, -i)).map((day) => {
      const n = counts.get(day) || 0;
      return { day, total: byDay.get(day)?.total ?? 0, n, incomplete: incomplete(day, n), today: day === todayDay };
    });
    const month = todayDay.slice(0, 7), year = todayDay.slice(0, 4);
    totals = {
      week: { total: week.reduce((a, r) => a + r.total, 0), incomplete: week.some((r) => r.incomplete), days: week },
      month: { month, total: months.find((m) => m.month === month)?.total ?? 0, ...span(`${month}-01`, todayDay) },
      year: { year, total: months.filter((m) => m.month.startsWith(year)).reduce((a, m) => a + m.total, 0), ...span(`${year}-01-01`, todayDay) },
    };
  }
  const monthRows = months.map((m) => {
    const missing = String(m.counts || "").split(",").filter(Boolean).filter((x) => { const [day, n] = x.split(":"); return incomplete(day, Number(n)); }).length;
    return { month: m.month, total: m.total, rainDays: m.rainDays, wettest: m.wettest, days: m.days, missing };
  });
  const years = [...new Set(monthRows.map((m) => m.month.slice(0, 4)))].map((year) => {
    const ms = monthRows.filter((m) => m.month.startsWith(year));
    const end = todayDay && todayDay.startsWith(year) ? todayDay : `${year}-12-31`;
    const span = Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${year}-01-01T12:00:00Z`)) / 86400e3) + 1;
    return { year, total: ms.reduce((a, m) => a + m.total, 0), rainDays: ms.reduce((a, m) => a + m.rainDays, 0), days: ms.reduce((a, m) => a + m.days, 0), span, missing: ms.reduce((a, m) => a + m.missing, 0), current: end === todayDay };
  });
  return {
    last,
    todayDay,
    window,
    totals,
    since: since[0]?.first ?? null,
    daily: daily.map((r) => ({ ...r, incomplete: incomplete(r.day, r.n), today: r.day === todayDay })),
    months: monthRows,
    years,
    wettest: wettest.filter((r) => r.total > 0).map((r) => ({ ...r, incomplete: incomplete(r.day, r.n), today: r.day === todayDay })),
    updated: last,
  };
}

export async function rainLastmod(env) {
  if (!env.DB) return null;
  return (await rows(env.DB, "SELECT MAX(at) AS last FROM rain_readings WHERE station = ?", RAIN_STATION))[0]?.last ?? null;
}

// --- shared content ---------------------------------------------------------

const inch = (x) => `${(Math.round((x ?? 0) * 100) / 100).toFixed(2)} in`;
const loc = (lang) => (lang === "es" ? "es-MX" : "en-US");
const dayText = (day, lang) => new Date(`${day}T12:00:00Z`).toLocaleDateString(loc(lang), { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
const shortDay = (day, lang) => new Date(`${day}T12:00:00Z`).toLocaleDateString(loc(lang), { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
const capFirst = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const monthText = (m, lang) => capFirst(new Date(`${m}-15T12:00:00Z`).toLocaleDateString(loc(lang), { timeZone: "UTC", month: "long", year: "numeric" }));
const monthName = (m, lang) => capFirst(new Date(`${m}-15T12:00:00Z`).toLocaleDateString(loc(lang), { timeZone: "UTC", month: "long" }));
const daysInMonth = (m) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };

const TITLE = ["Crosby, TX Rain Totals", "Totales de lluvia en Crosby, TX"];

function intro(lang) {
  return T(
    lang,
    "How much rain has fallen near Crosby, measured every 15 minutes at the Lake Houston dam, about 5 miles west of town.",
    "Cuánta lluvia ha caído cerca de Crosby, medida cada 15 minutos en la presa de Lake Houston, a unos 8 km al oeste del pueblo.",
  );
}

// What a reader needs beside the numbers. The rest (how the totals are summed,
// revisions, sensor errors) is on /methods.
function notes(d, lang) {
  return [
    T(lang, "Provisional data from the U.S. Geological Survey's weather station at the dam. Rain can differ a lot over a few miles, so Crosby can get more or less than the dam.", "Datos provisionales de la estación meteorológica del Servicio Geológico de EE. UU. en la presa. La lluvia puede variar mucho en pocas millas, así que en Crosby puede caer más o menos que en la presa."),
    T(lang, "A day or total marked incomplete is missing some readings, so it may be low; it is not evidence that no rain fell. A rain day has at least 0.01 in.", "Un día o total marcado como incompleto carece de algunas lecturas, así que puede ser bajo; no prueba que no haya llovido. Un día de lluvia tiene al menos 0.01 in."),
    T(lang, `The record starts on ${d.since ? dayText(d.since, lang) : "its first reading"}.`, `El registro empieza el ${d.since ? dayText(d.since, lang) : "día de su primera lectura"}.`),
  ];
}

// The four headline totals, each with an incomplete flag.
function tiles(d, lang) {
  if (!d.totals) return [];
  const t = d.totals, w = d.window.day;
  return [
    { label: T(lang, "Last 24 hours", "Últimas 24 horas"), value: w && w.n ? inch(w.s) : "—", incomplete: !w || w.n < 96 },
    { label: T(lang, "Last 7 days", "Últimos 7 días"), value: inch(t.week.total), incomplete: t.week.incomplete },
    { label: T(lang, `${monthName(t.month.month, lang)} so far`, `${monthName(t.month.month, lang)} hasta ahora`), value: inch(t.month.total), incomplete: t.month.incomplete },
    { label: T(lang, `${t.year.year} so far`, `${t.year.year} hasta ahora`), value: inch(t.year.total), incomplete: t.year.incomplete },
  ];
}
const hourText = (d, lang) => (d.window.hour && d.window.hour.n ? inch(d.window.hour.s) : T(lang, "no readings", "sin lecturas"));
// A day with no readings at all says so; a day short of readings is
// incomplete; the day in progress is "so far" while it has every reading due.
const dayFlag = (r, lang) => (!r.n ? T(lang, "(no readings)", "(sin lecturas)") : r.incomplete ? T(lang, "(incomplete)", "(incompleto)") : r.today ? T(lang, "(so far)", "(hasta ahora)") : "");
const dayValue = (r) => (r.n ? inch(r.total) : "—");
// A year or month the record does not fully cover is labelled by its span, so
// a first year of 63 days does not read as a drought year.
const fromText = (day, lang) => new Date(`${day}T12:00:00Z`).toLocaleDateString(loc(lang), { timeZone: "UTC", month: lang === "es" ? "long" : "short", day: "numeric" });
const startsIn = (since, prefix, first) => !!since && since.startsWith(prefix) && since > first;
function yearLabel(y, since, lang) {
  if (startsIn(since, y.year, `${y.year}-01-01`)) {
    const from = fromText(since, lang);
    return y.current ? T(lang, `${y.year} (from ${from}, so far)`, `${y.year} (desde el ${from}, hasta ahora)`) : T(lang, `${y.year} (from ${from})`, `${y.year} (desde el ${from})`);
  }
  return y.current ? T(lang, `${y.year} so far`, `${y.year} hasta ahora`) : y.year;
}
const monthLabel = (m, since, lang) => (startsIn(since, m, `${m}-01`) ? T(lang, `${monthText(m, lang)} (from ${fromText(since, lang)})`, `${monthText(m, lang)} (desde el ${fromText(since, lang)})`) : monthText(m, lang));

// --- HTML ---------------------------------------------------------------------

export function rainHtml(d, lang) {
  const page = pageFor(PATH);
  const title = T(lang, ...TITLE);
  const desc = T(lang, page.desc.en, page.desc.es);
  const flag = (r) => { const f = dayFlag(r, lang); return f ? ` <span class="inc">${f}</span>` : ""; };
  const incTag = ` <span class="inc">${T(lang, "(incomplete)", "(incompleto)")}</span>`;
  const week = d.totals?.week.days ?? [];
  const wmax = Math.max(0.01, ...week.map((r) => r.total));

  return `<!DOCTYPE html>
<html lang="${T(lang, "en", "es-MX")}">
<head>
<meta charset="utf-8">
<title>${esc(title)} &mdash; crosbynews.com</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${canonicalFor(PATH, lang)}">
${sharedHead(lang)}
<link rel="canonical" href="${canonicalFor(PATH, lang)}">
${hreflangTags(PATH)}
${JSONLD_SITE}
<style>${BASE_CSS}
  .lede { margin:0.7rem 0 0; font-size:1.02rem; }
  .intro { color:var(--muted); margin:0.6rem 0 0; }
  .now, .week { background:var(--card); border-radius:12px; padding:0.85rem 1rem; box-shadow:0 1px 3px rgba(0,0,0,0.07); margin-top:1rem; }
  .now h2, .week h2 { margin:0 0 0.5rem; font-size:1.05rem; }
  .now dl { display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:0.6rem 1rem; margin:0; }
  .now dt { font-size:0.85rem; color:var(--muted); }
  .now dd { margin:0; font-size:1.6rem; font-weight:800; line-height:1.2; }
  .now dd .inc { display:block; font-size:0.78rem; font-weight:400; }
  .now .meta { margin:0.6rem 0 0; font-size:0.82rem; color:var(--muted); }
  .bars { list-style:none; margin:0; padding:0; }
  .bars li { display:grid; grid-template-columns:6.5rem 1fr 4.2rem; gap:0.6rem; align-items:center; padding:0.25rem 0; }
  .bars .bar { height:0.7rem; border-radius:4px; background:color-mix(in srgb, var(--line) 60%, transparent); overflow:hidden; }
  .bars .bar span { display:block; height:100%; background:var(--accent); border-radius:4px; }
  .bars .v { text-align:right; font-weight:700; white-space:nowrap; }
  .bars .d { white-space:nowrap; }
  .bars .inc { grid-column:1 / -1; margin-top:-0.3rem; }
  .tbl-wrap { overflow-x:auto; margin-top:0.5rem; }
  .tbl { border-collapse:collapse; font-size:0.88rem; width:100%; }
  .tbl th, .tbl td { border:1px solid var(--line); padding:0.35rem 0.55rem; text-align:left; vertical-align:top; }
  .tbl th { background:var(--card); }
  .tbl .num { white-space:nowrap; }
  .inc { color:var(--muted); font-size:0.8rem; }
  .notes { font-size:0.88rem; padding-left:1.2rem; }
  .notes li { margin:0.3rem 0; }
</style>
</head>
<body>
${topbar(PATH, lang)}
<main id="main">
  ${weatherTabs(PATH, lang)}
  <h1>${esc(title)}</h1>
  <p class="lede">${esc(intro(lang))}</p>

  <section class="now" data-nosnippet>
    <h2>${T(lang, "Rain totals", "Totales de lluvia")}</h2>
    ${
      d.last
        ? `<dl>
${tiles(d, lang).map((x) => `      <div><dt>${esc(x.label)}</dt><dd>${esc(x.value)}${x.incomplete ? incTag : ""}</dd></div>`).join("\n")}
    </dl>
    <p class="meta">${T(lang, "Last hour", "Última hora")}: ${esc(hourText(d, lang))}. ${T(lang, "Through the reading of", "Hasta la lectura de")} ${dateStamp(d.last, lang)}. ${T(lang, "Provisional USGS data.", "Datos provisionales del USGS.")}</p>`
        : `<p class="none">${T(lang, "No readings recorded yet.", "Aún no hay lecturas registradas.")}</p>`
    }
  </section>

  ${
    week.length
      ? `<section class="week" data-nosnippet>
    <h2>${T(lang, "The last 7 days", "Los últimos 7 días")}</h2>
    <ul class="bars">
${week.map((r) => `      <li><span class="d"><time datetime="${esc(r.day)}">${esc(shortDay(r.day, lang))}</time></span><span class="bar"><span style="width:${Math.round((r.total / wmax) * 100)}%"></span></span><span class="v">${esc(dayValue(r))}</span>${dayFlag(r, lang) ? `<span class="inc">${dayFlag(r, lang)}</span>` : ""}</li>`).join("\n")}
    </ul>
  </section>`
      : ""
  }

  ${
    d.years.length
      ? `<h2>${T(lang, "Rain by year", "Lluvia por año")}</h2>
  ${scrollBox(T(lang, "Rain by year", "Lluvia por año"))}<table class="tbl">
    <thead><tr><th>${T(lang, "Year", "Año")}</th><th>${T(lang, "Total", "Total")}</th><th>${T(lang, "Rain days", "Días de lluvia")}</th><th>${T(lang, "Days recorded", "Días registrados")}</th></tr></thead>
    <tbody>
${d.years.map((y) => `      <tr><td>${esc(yearLabel(y, d.since, lang))}</td><td class="num">${esc(inch(y.total))}</td><td class="num">${esc(y.rainDays)}</td><td class="num">${esc(`${y.days} / ${y.span}`)}${y.missing ? ` <span class="inc">${esc(T(lang, `(${y.missing} incomplete)`, `(${y.missing} incompletos)`))}</span>` : ""}</td></tr>`).join("\n")}
    </tbody>
  </table></div>`
      : ""
  }

  <h2>${T(lang, "Rain by month", "Lluvia por mes")}</h2>
  ${
    d.months.length
      ? `${scrollBox(T(lang, "Rain by month", "Lluvia por mes"))}<table class="tbl">
    <thead><tr><th>${T(lang, "Month", "Mes")}</th><th>${T(lang, "Total", "Total")}</th><th>${T(lang, "Rain days", "Días de lluvia")}</th><th>${T(lang, "Wettest day", "Día más lluvioso")}</th><th>${T(lang, "Days recorded", "Días registrados")}</th></tr></thead>
    <tbody>
${d.months.map((m) => `      <tr><td>${esc(monthLabel(m.month, d.since, lang))}</td><td class="num">${esc(inch(m.total))}</td><td class="num">${esc(m.rainDays)}</td><td class="num">${esc(inch(m.wettest))}</td><td class="num">${esc(`${m.days} / ${daysInMonth(m.month)}`)}${m.missing ? ` <span class="inc">${esc(T(lang, `(${m.missing} incomplete)`, `(${m.missing} incompletos)`))}</span>` : ""}</td></tr>`).join("\n")}
    </tbody>
  </table></div>`
      : `<p class="none">${T(lang, "No readings recorded yet.", "Aún no hay lecturas registradas.")}</p>`
  }

  ${
    d.wettest.length
      ? `<h2>${T(lang, "Wettest days on record", "Días más lluviosos del registro")}</h2>
  ${scrollBox(T(lang, "Wettest days on record", "Días más lluviosos del registro"))}<table class="tbl">
    <thead><tr><th>#</th><th>${T(lang, "Day", "Día")}</th><th>${T(lang, "Total", "Total")}</th><th>${T(lang, "Heaviest 15 minutes", "15 minutos más intensos")}</th></tr></thead>
    <tbody>
${d.wettest.map((r, i) => `      <tr><td>${i + 1}</td><td><time datetime="${esc(r.day)}">${esc(dayText(r.day, lang))}</time>${flag(r)}</td><td class="num">${esc(inch(r.total))}</td><td class="num">${esc(inch(r.peak))}</td></tr>`).join("\n")}
    </tbody>
  </table></div>`
      : ""
  }

  ${
    d.daily.length
      ? `<h2>${T(lang, "Day by day, the last 31 days", "Día por día, los últimos 31 días")}</h2>
  ${scrollBox(T(lang, "Day by day, the last 31 days", "Día por día, los últimos 31 días"))}<table class="tbl">
    <thead><tr><th>${T(lang, "Day", "Día")}</th><th>${T(lang, "Total", "Total")}</th></tr></thead>
    <tbody>
${d.daily.map((r) => `      <tr><td><time datetime="${esc(r.day)}">${esc(dayText(r.day, lang))}</time>${flag(r)}</td><td class="num">${esc(inch(r.total))}</td></tr>`).join("\n")}
    </tbody>
  </table></div>`
      : ""
  }

  <h2>${T(lang, "About these numbers", "Sobre estas cifras")}</h2>
  <ul class="notes">
${notes(d, lang).map((n) => `    <li>${esc(n)}</li>`).join("\n")}
  </ul>
  ${linkRow(lang, [{ path: "/weather", label: T(lang, "Rain in the forecast", "Lluvia en el pronóstico") }, { path: "/water", label: T(lang, "Water levels", "Niveles de agua") }, { path: "/methods", hash: "#rain", label: T(lang, "How these totals are made", "Cómo se calculan estos totales") }, { url: RAIN_STATION_URL, label: T(lang, "USGS station page", "Página de la estación del USGS") }])}
</main>
${footer({ page: PATH, lang, source: T(lang, `Rain data from the U.S. Geological Survey, station 08072000 (<a href="${RAIN_STATION_URL}">Lake Houston near Sheldon</a>).`, `Datos de lluvia del Servicio Geológico de EE. UU., estación 08072000 (<a href="${RAIN_STATION_URL}">Lake Houston cerca de Sheldon</a>).`) })}
</body>
</html>`;
}

// --- Markdown -----------------------------------------------------------------

export function rainMarkdown(d, lang) {
  const out = [`# ${T(lang, ...TITLE)}`, "", intro(lang), ""];
  out.push(`## ${T(lang, "Rain totals", "Totales de lluvia")}`, "");
  if (d.last) {
    for (const x of tiles(d, lang)) out.push(`- ${x.label}: ${x.value}${x.incomplete ? ` ${T(lang, "(incomplete)", "(incompleto)")}` : ""}`);
    out.push(`- ${T(lang, "Last hour", "Última hora")}: ${hourText(d, lang)}`, "", `${T(lang, "Through the reading of", "Hasta la lectura de")} ${fmt(d.last, { dateStyle: "medium", timeStyle: "short" }, lang)} CT. ${T(lang, "Provisional USGS data.", "Datos provisionales del USGS.")}`, "");
    out.push(`## ${T(lang, "The last 7 days", "Los últimos 7 días")}`, "");
    for (const r of d.totals.week.days) out.push(`- ${shortDay(r.day, lang)}: ${dayValue(r)}${dayFlag(r, lang) ? ` ${dayFlag(r, lang)}` : ""}`);
    out.push("");
  } else out.push(T(lang, "No readings recorded yet.", "Aún no hay lecturas registradas."), "");
  const inc = (r) => (dayFlag(r, lang) ? ` ${dayFlag(r, lang)}` : "");
  if (d.years.length) {
    out.push(`## ${T(lang, "Rain by year", "Lluvia por año")}`, "", `| ${T(lang, "Year", "Año")} | ${T(lang, "Total", "Total")} | ${T(lang, "Rain days", "Días de lluvia")} | ${T(lang, "Days recorded", "Días registrados")} |`, "|---|---|---|---|");
    for (const y of d.years) out.push(`| ${yearLabel(y, d.since, lang)} | ${inch(y.total)} | ${y.rainDays} | ${y.days} / ${y.span}${y.missing ? ` (${y.missing} ${T(lang, "incomplete", "incompletos")})` : ""} |`);
    out.push("");
  }
  if (d.months.length) {
    out.push(`## ${T(lang, "Rain by month", "Lluvia por mes")}`, "", `| ${T(lang, "Month", "Mes")} | ${T(lang, "Total", "Total")} | ${T(lang, "Rain days", "Días de lluvia")} | ${T(lang, "Wettest day", "Día más lluvioso")} | ${T(lang, "Days recorded", "Días registrados")} |`, "|---|---|---|---|---|");
    for (const m of d.months) out.push(`| ${monthLabel(m.month, d.since, lang)} | ${inch(m.total)} | ${m.rainDays} | ${inch(m.wettest)} | ${m.days} / ${daysInMonth(m.month)}${m.missing ? ` (${m.missing} ${T(lang, "incomplete", "incompletos")})` : ""} |`);
    out.push("");
  }
  if (d.wettest.length) {
    out.push(`## ${T(lang, "Wettest days on record", "Días más lluviosos del registro")}`, "", `| # | ${T(lang, "Day", "Día")} | ${T(lang, "Total", "Total")} | ${T(lang, "Heaviest 15 minutes", "15 minutos más intensos")} |`, "|---|---|---|---|");
    d.wettest.forEach((r, i) => out.push(`| ${i + 1} | ${dayText(r.day, lang)}${inc(r)} | ${inch(r.total)} | ${inch(r.peak)} |`));
    out.push("");
  }
  if (d.daily.length) {
    out.push(`## ${T(lang, "Day by day, the last 31 days", "Día por día, los últimos 31 días")}`, "", `| ${T(lang, "Day", "Día")} | ${T(lang, "Total", "Total")} |`, "|---|---|");
    for (const r of d.daily) out.push(`| ${dayText(r.day, lang)}${inc(r)} | ${inch(r.total)} |`);
    out.push("");
  }
  out.push(`## ${T(lang, "About these numbers", "Sobre estas cifras")}`, "", ...notes(d, lang).map((n) => `- ${n}`), "", `${T(lang, "How these totals are worked out", "Cómo se calculan estos totales")}: ${canonicalFor("/methods", lang)}#rain`, "");
  out.push("---", `${T(lang, "Rain data from the U.S. Geological Survey, station 08072000 (Lake Houston near Sheldon)", "Datos de lluvia del Servicio Geológico de EE. UU., estación 08072000 (Lake Houston cerca de Sheldon)")}: ${RAIN_STATION_URL} · [crosbynews.com](${SITE}${lang === "es" ? "/es" : "/"})`);
  return out.join("\n");
}
