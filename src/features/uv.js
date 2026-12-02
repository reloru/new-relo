// /uv — the EPA's UV index forecast for Crosby's ZIP code, hour by hour, or
// uvindexapi.com's or OpenUV.io's while EPA's hourly product is down (named
// on the page).
//
// The numbers are the same ones /weather and the front page show (data.uv in
// the weather cache, written by fetchUv() in features/air.js); this page adds
// the day's hours and what each level means. The guidance quotes the EPA's
// own UV Index Scale page, which groups the index into three bands.

import { T, canonicalFor, hreflangTags, esPath } from "../i18n.js";
import { esc, dateStamp } from "../lib/format.js";
import { TZ } from "../config.js";
import { BASE_CSS } from "../assets/base-css.js";
import { topbar, footer, weatherTabs, linkRow, scrollBox } from "../chrome.js";
import { JSONLD_SITE, sharedHead } from "../seo.js";
import { uvCurrent, uvPeakOn, uvCategory, uvFocusDate, ctDateStr, UV_ZIP, uvAltSource, uvAttributionHtml, UVINDEX_SITE, OPENUV_SITE } from "./air.js";

const PATH = "/uv";
export const EPA_UV_SCALE_URL = "https://www.epa.gov/sunsafety/uv-index-scale-0";

// The EPA's three bands, quoted from its UV Index Scale page.
export const UV_BANDS = [
  {
    max: 2, range: "0–2", name: ["Low", "Bajo"],
    what: [
      "No protection needed. You can safely stay outside using minimal sun protection.",
      "No se necesita protección. Puedes quedarte afuera con una protección solar mínima.",
    ],
  },
  {
    max: 7, range: "3–7", name: ["Moderate to high", "Moderado a alto"],
    what: [
      "Protection needed. Seek shade during late morning through mid-afternoon. When outside, generously apply broad-spectrum SPF-15 or higher sunscreen on exposed skin, and wear protective clothing, a wide-brimmed hat, and sunglasses.",
      "Se necesita protección. Busca sombra desde media mañana hasta media tarde. Afuera, aplica abundante protector solar de amplio espectro FPS 15 o más en la piel expuesta, y usa ropa protectora, sombrero de ala ancha y lentes de sol.",
    ],
  },
  {
    max: Infinity, range: "8+", name: ["Very high to extreme", "Muy alto a extremo"],
    what: [
      "Extra protection needed. Be careful outside, especially during late morning through mid-afternoon. If your shadow is shorter than you, seek shade and wear protective clothing, a wide-brimmed hat, and sunglasses, and generously apply a minimum of SPF-15, broad-spectrum sunscreen on exposed skin.",
      "Se necesita protección extra. Ten cuidado afuera, sobre todo desde media mañana hasta media tarde. Si tu sombra es más corta que tú, busca sombra, usa ropa protectora, sombrero de ala ancha y lentes de sol, y aplica abundante protector solar de amplio espectro FPS 15 como mínimo en la piel expuesta.",
    ],
  },
];
export const uvBand = (v) => UV_BANDS.find((b) => v <= b.max);

// Colour class per EPA/WHO category, the same fills /air uses for its bands.
const uvLevel = (v) => (v >= 11 ? "ext" : v >= 8 ? "vhigh" : v >= 6 ? "high" : v >= 3 ? "mod" : "low");
const uvClass = (v) => `u-${uvLevel(v)}`;

const loc = (lang) => (lang === "es" ? "es-MX" : "en-US");
// Always used after a comma, so Spanish keeps its lowercase weekday.
const dayName = (date, lang) => new Date(`${date}T18:00:00Z`).toLocaleDateString(loc(lang), { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" });
const hourName = (h, lang) => new Date(Date.UTC(2000, 0, 1, h)).toLocaleString(loc(lang), { timeZone: "UTC", hour: "numeric" });

// What the page shows: the forecast day (tomorrow once today's daytime
// forecast has gone, as on /weather), its peak and hours, and the current
// hour's value when the day is today.
export function uvView(data) {
  const date = uvFocusDate(data);
  const today = date === ctDateStr(Date.now());
  const hours = (data?.uv?.hourly ?? []).filter((e) => e.date === date).sort((a, b) => a.hour - b.hour);
  const nowHour = today ? Number(new Date().toLocaleString("en-US", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" })) % 24 : null;
  return { date, today, peak: uvPeakOn(data, date), hours, now: today ? uvCurrent(data) : null, nowHour };
}

const TITLE = ["Crosby, TX UV Index", "Índice UV de Crosby, TX"];
const DESC = [
  "The EPA's UV index forecast for Crosby, TX: the day's peak, hour by hour, and what each level means for protecting your skin.",
  "El pronóstico del índice UV de la EPA para Crosby, TX: el pico del día, hora por hora, y qué significa cada nivel para proteger tu piel.",
];
const intro = (lang, alt) =>
  alt
    ? T(
        lang,
        "A forecast of the sun's ultraviolet strength for Crosby. The higher the number, the faster unprotected skin burns.",
        "Un pronóstico de la fuerza ultravioleta del sol para Crosby. Entre más alto el número, más rápido se quema la piel sin protección.",
      )
    : T(
    lang,
    `The EPA's forecast of the sun's ultraviolet strength for Crosby's ZIP code, ${UV_ZIP}. The higher the number, the faster unprotected skin burns.`,
    `El pronóstico de la EPA de la fuerza ultravioleta del sol para el código postal de Crosby, ${UV_ZIP}. Entre más alto el número, más rápido se quema la piel sin protección.`,
  );
// While the numbers are uvindexapi.com's, the page says so beside them, with
// the link its licence requires.
const ALT_SITE = { uvindexapi: [UVINDEX_SITE, "uvindexapi.com"], openuv: [OPENUV_SITE, "OpenUV.io"] };
// OpenUV.io's numbers are clear-sky; `adjusted` says whether this site lowered
// them for the NWS sky-cover forecast (applyCloudCover in air.js).
const altNote = (lang, alt, adjusted) =>
  alt === "openuv"
    ? adjusted
      ? T(
          lang,
          "The EPA's UV forecasts and uvindexapi.com are not available right now, so these numbers are OpenUV.io's forecast. OpenUV.io calculates UV for a clear sky; this site lowers each hour for the National Weather Service's forecast cloud cover, with the factors OpenUV.io publishes (down to 31% under overcast skies).",
          "Los pronósticos UV de la EPA y uvindexapi.com no están disponibles en este momento, así que estas cifras son el pronóstico de OpenUV.io. OpenUV.io calcula el UV para un cielo despejado; este sitio reduce cada hora según la nubosidad pronosticada por el Servicio Meteorológico Nacional, con los factores que publica OpenUV.io (hasta el 31% con cielo cubierto).",
        )
      : T(
          lang,
          "The EPA's UV forecasts and uvindexapi.com are not available right now, so these numbers are OpenUV.io's forecast. OpenUV.io calculates UV for a clear sky, and the cloud-cover forecast to adjust it is not available right now, so under clouds the real UV is lower.",
          "Los pronósticos UV de la EPA y uvindexapi.com no están disponibles en este momento, así que estas cifras son el pronóstico de OpenUV.io. OpenUV.io calcula el UV para un cielo despejado, y el pronóstico de nubosidad para ajustarlo no está disponible en este momento, así que con nubes el UV real es menor.",
        )
    : T(
        lang,
        "The EPA's hourly UV forecast is not available right now, so these numbers are uvindexapi.com's forecast, which it says comes from NOAA.",
        "El pronóstico UV por hora de la EPA no está disponible en este momento, así que estas cifras son el pronóstico de uvindexapi.com, que dice que proviene de la NOAA.",
      );
// The note with the source's name as a link (HTML) or Markdown link.
const altNoteHtml = (lang, alt, adjusted) => { const [url, name] = ALT_SITE[alt]; return esc(altNote(lang, alt, adjusted)).replace(name, `<a href="${url}">${name}</a>`); };
const altNoteMd = (lang, alt, adjusted) => { const [url, name] = ALT_SITE[alt]; return altNote(lang, alt, adjusted).replace(name, `[${name}](${url})`); };
const peakLabel = (v, lang) => (v.today ? T(lang, "Peak today", "Pico de hoy") : T(lang, "Peak tomorrow", "Pico de mañana"));
const shadowRule = (lang) =>
  T(
    lang,
    "The EPA's shadow rule: if your shadow is taller than you are, in the early morning and late afternoon, your UV exposure is likely lower. If it is shorter than you are, around midday, you are getting more; seek shade and protect your skin and eyes.",
    "La regla de la sombra de la EPA: si tu sombra es más alta que tú, temprano en la mañana y al final de la tarde, tu exposición a los rayos UV probablemente es menor. Si es más corta que tú, alrededor del mediodía, recibes más; busca sombra y protege tu piel y tus ojos.",
  );

export function uvHtml(data, lang) {
  const v = uvView(data ?? {});
  const title = T(lang, ...TITLE);
  const desc = T(lang, ...DESC);
  const max = Math.max(1, ...v.hours.map((h) => h.value));
  const band = v.peak != null ? uvBand(v.peak) : null;
  const alt = ALT_SITE[uvAltSource(data)] ? uvAltSource(data) : null;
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
  .intro { color:var(--muted); margin:0.6rem 0 0; }
  .uv-hero { display:flex; align-items:center; gap:1.1rem; border-radius:16px; padding:1.1rem 1.3rem; margin-top:1rem; color:#fff; }
  .uv-num { font-size:3rem; font-weight:800; line-height:1; flex:none; }
  .uv-cat { margin:0; font-size:1.35rem; font-weight:800; line-height:1.15; }
  .uv-sub { margin:0.25rem 0 0; font-size:0.95rem; }
  .u-low { background:linear-gradient(135deg,#15693a,#1e8649); }
  .u-mod { background:linear-gradient(135deg,#846600,#90710f); }
  .u-high { background:linear-gradient(135deg,#c2410c,#cc490f); }
  .u-vhigh { background:linear-gradient(135deg,#c92a2a,#d63030); }
  .u-ext { background:linear-gradient(135deg,#7b2ff7,#9146ff); }
  .b-low { --pg:#1f8b4c; } .b-mod { --pg:#b58900; } .b-high { --pg:#d9480f; } .b-vhigh { --pg:#c92a2a; } .b-ext { --pg:#7b2ff7; }
  .card { background:var(--card); border-radius:12px; padding:0.85rem 1rem; margin-top:1rem; box-shadow:0 1px 3px rgba(0,0,0,0.07); }
  .card h2 { margin:0 0 0.5rem; font-size:1.05rem; }
  .card p { margin:0.4rem 0 0; }
  .bars { list-style:none; margin:0; padding:0; }
  .bars li { display:grid; grid-template-columns:4rem 1fr 6.5rem; gap:0.6rem; align-items:center; padding:0.2rem 0; }
  .bars .bar { height:0.7rem; border-radius:4px; background:color-mix(in srgb, var(--line) 60%, transparent); overflow:hidden; }
  .bars .bar span { display:block; height:100%; border-radius:4px; background:var(--pg,#9aa4af); }
  .bars .v { text-align:right; white-space:nowrap; }
  .bars .v strong { margin-right:0.3rem; }
  .bars .now { font-weight:700; }
  .guide { margin-top:1.6rem; }
  .guide h2 { font-size:1.15rem; }
  .guide p { font-size:0.95rem; line-height:1.55; }
  .scale-wrap { overflow-x:auto; }
  .scale { border-collapse:collapse; margin-top:0.5rem; font-size:0.9rem; }
  .scale th, .scale td { border:1px solid var(--line); padding:0.4rem 0.6rem; text-align:left; vertical-align:top; }
  .scale th { background:var(--card); }
  .scale td:first-child { white-space:nowrap; }
</style>
</head>
<body>
${topbar(PATH, lang)}
<main id="main">
  ${weatherTabs(PATH, lang)}
  <h1>${esc(title)}</h1>
  <p class="intro">${esc(intro(lang, alt))}</p>
  ${alt && v.peak != null ? `<p class="intro" data-nosnippet>${altNoteHtml(lang, alt, data?.uv?.cloudAdjusted === true)}</p>` : ""}
  ${
    v.peak != null
      ? `<div class="uv-hero ${uvClass(v.peak)}" data-nosnippet>
    <span class="uv-num">${esc(v.peak)}</span>
    <div>
      <p class="uv-cat">${esc(uvCategory(v.peak, lang))}</p>
      <p class="uv-sub">${esc(peakLabel(v, lang))}, ${esc(dayName(v.date, lang))}${v.now != null ? `. ${T(lang, "Right now", "Ahora")}: ${esc(v.now)} (${esc(uvCategory(v.now, lang))})` : ""}</p>
    </div>
  </div>
  <section class="card" data-nosnippet>
    <h2>${T(lang, "What to do", "Qué hacer")}</h2>
    <p>${esc(T(lang, ...band.what))}</p>
  </section>
  ${
    v.hours.length
      ? `<section class="card" data-nosnippet>
    <h2>${T(lang, "Hour by hour", "Hora por hora")}, ${esc(dayName(v.date, lang))}</h2>
    <ul class="bars">
${v.hours.map((h) => `      <li class="b-${uvLevel(h.value)}${h.hour === v.nowHour ? " now" : ""}"><span>${esc(hourName(h.hour, lang))}</span><span class="bar"><span style="width:${Math.round((h.value / max) * 100)}%"></span></span><span class="v"><strong>${esc(h.value)}</strong>${esc(uvCategory(h.value, lang))}</span></li>`).join("\n")}
    </ul>
  </section>`
      : `<p class="intro" data-nosnippet>${T(lang, "The EPA's hour-by-hour forecast is not available right now; the number above is its forecast peak for the day.", "El pronóstico hora por hora de la EPA no está disponible en este momento; el número de arriba es su pico previsto para el día.")}</p>`
  }`
      : `<p class="intro" data-nosnippet>${T(lang, "The EPA's UV forecast is not available right now.", "El pronóstico UV de la EPA no está disponible en este momento.")}</p>`
  }
  ${data?.updated ? `<p class="intro">${T(lang, "Checked", "Verificado")} ${dateStamp(data.updated, lang)}.</p>` : ""}
  <section class="guide">
    <h2>${T(lang, "How to read the UV index", "Cómo leer el índice UV")}</h2>
    ${scrollBox(T(lang, "How to read the UV index", "Cómo leer el índice UV"), "scale-wrap")}<table class="scale">
      <tr><th>${T(lang, "UV index", "Índice UV")}</th><th>${T(lang, "Level", "Nivel")}</th><th>${T(lang, "What the EPA advises", "Lo que aconseja la EPA")}</th></tr>
${UV_BANDS.map((b) => `      <tr><td>${esc(b.range)}</td><td>${esc(T(lang, ...b.name))}</td><td>${esc(T(lang, ...b.what))}</td></tr>`).join("\n")}
    </table></div>
    <p>${esc(shadowRule(lang))}</p>
    ${linkRow(lang, [{ path: "/weather", label: T(lang, "Weather forecast", "Pronóstico del clima") }, { path: "/air", label: T(lang, "Air quality", "Calidad del aire") }, { path: "/methods", hash: "#air", label: T(lang, "How these numbers are made", "Cómo se obtienen estas cifras") }, { url: EPA_UV_SCALE_URL, label: T(lang, "EPA UV index scale", "Escala del índice UV de la EPA") }])}
  </section>
</main>
${footer({ page: PATH, lang, source: alt ? uvAttributionHtml(lang, alt) : T(lang, `UV forecast from the <a href="https://www.epa.gov/sunsafety">U.S. Environmental Protection Agency</a>.`, `Pronóstico UV de la <a href="https://www.epa.gov/sunsafety">Agencia de Protección Ambiental de EE. UU.</a>`), data })}
</body>
</html>`;
}

export function uvMarkdown(data, lang) {
  const v = uvView(data ?? {});
  const alt = ALT_SITE[uvAltSource(data)] ? uvAltSource(data) : null;
  const out = [`# ${T(lang, ...TITLE)}`, "", intro(lang, alt), ""];
  if (alt && v.peak != null) out.push(altNoteMd(lang, alt, data?.uv?.cloudAdjusted === true), "");
  if (v.peak != null) {
    out.push(`**${peakLabel(v, lang)}, ${dayName(v.date, lang)}: ${v.peak} (${uvCategory(v.peak, lang)})**${v.now != null ? `. ${T(lang, "Right now", "Ahora")}: ${v.now} (${uvCategory(v.now, lang)})` : ""}`, "");
    out.push(`## ${T(lang, "What to do", "Qué hacer")}`, "", T(lang, ...uvBand(v.peak).what), "");
    if (v.hours.length) {
      out.push(`## ${T(lang, "Hour by hour", "Hora por hora")}, ${dayName(v.date, lang)}`, "", `| ${T(lang, "Hour", "Hora")} | ${T(lang, "UV index", "Índice UV")} | ${T(lang, "Level", "Nivel")} |`, "|---|---|---|");
      for (const h of v.hours) out.push(`| ${hourName(h.hour, lang)} | ${h.value} | ${uvCategory(h.value, lang)} |`);
      out.push("");
    } else out.push(T(lang, "The EPA's hour-by-hour forecast is not available right now; the number above is its forecast peak for the day.", "El pronóstico hora por hora de la EPA no está disponible en este momento; el número de arriba es su pico previsto para el día."), "");
  } else out.push(T(lang, "The EPA's UV forecast is not available right now.", "El pronóstico UV de la EPA no está disponible en este momento."), "");
  out.push(`## ${T(lang, "How to read the UV index", "Cómo leer el índice UV")}`, "", `| ${T(lang, "UV index", "Índice UV")} | ${T(lang, "Level", "Nivel")} | ${T(lang, "What the EPA advises", "Lo que aconseja la EPA")} |`, "|---|---|---|");
  for (const b of UV_BANDS) out.push(`| ${b.range} | ${T(lang, ...b.name)} | ${T(lang, ...b.what)} |`);
  out.push("", shadowRule(lang), "", "---", `${alt ? T(lang, "UV forecast from", "Pronóstico UV de") + ` ${ALT_SITE[alt][1]}: ${ALT_SITE[alt][0]}` : `${T(lang, "UV forecast from the U.S. Environmental Protection Agency", "Pronóstico UV de la Agencia de Protección Ambiental de EE. UU.")}: ${EPA_UV_SCALE_URL}`} · [crosbynews.com](${canonicalFor("/", lang)})`);
  return out.join("\n");
}
