// Atlantic tropical outlook from the NOAA National Hurricane Center.
//
// An empty storms array is the normal quiet-basin state, not an error.
// Movement shows a compass direction only: movementSpeed's unit is not clearly
// documented upstream, and guessing it would put a wrong number on a
// hurricane page.

import { T, inEnglish, canonicalFor, hreflangTags, translateDir } from "../i18n.js";
import { esc, fullTime, dateStamp } from "../lib/format.js";
import { BASE_CSS } from "../assets/base-css.js";
import { TZ } from "../config.js";
import { topbar, footer } from "../chrome.js";
import { JSONLD_SITE, sharedHead } from "../seo.js";

// Cron + KV pattern like water/calendar: the cron refreshes the `tropics` key
// (throttled ~hourly — NHC advisories update every 2-6h) from NHC's
// CurrentStorms.json, filtered to the Atlantic basin (storm ids "al..." —
// East/Central Pacific storms don't threaten Crosby). The /tropics page and
// the homepage strip self-hide when nothing is active, which is most of the
// year. Worker reachability to www.nhc.noaa.gov was canary-verified from the
// deployed Worker runtime before this shipped (200, real body).
export const TROPICS_KV_KEY = "tropics";

// The cron refreshes the outlook about hourly all year. NHC issues routine
// Atlantic outlooks four times a day from May 15 through November 30 and a
// special one whenever a disturbance needs it the rest of the year
// (nhc.noaa.gov/aboutnhcprod.shtml), so a seasonal throttle either misses May
// 15–31 or leaves an off-season special outlook unread for up to a day. Two
// small NHC requests and one KV write an hour is the whole cost.
export const TROPICS_MAX_AGE_MS = 3600 * 1000;

export function tropicsDue(cur, now = Date.now()) {
  if (!cur || !Array.isArray(cur.storms)) return true;
  const t = Date.parse(cur.updated ?? "");
  return !Number.isFinite(t) || now - t > TROPICS_MAX_AGE_MS;
}

// Routine-outlook season by the Central-time calendar date, May 15 – Nov 30.
export function inRoutineOutlookSeason(now = new Date()) {
  const md = new Date(now).toLocaleDateString("en-CA", { timeZone: TZ }).slice(5);
  return md >= "05-15" && md <= "11-30";
}

// When NHC published the outlook the page describes, and, outside the routine
// season, why that can be weeks ago. `stamp` renders the instant: a <time> tag
// for HTML, plain text for Markdown.
export function tropicsOutlookNote(data, lang, stamp, now = new Date()) {
  const parts = [];
  if (data?.outlookIssued) {
    parts.push(
      T(
        lang,
        `The National Hurricane Center's latest Atlantic outlook was published ${stamp(data.outlookIssued)}.`,
        `La perspectiva del Atlántico más reciente del Centro Nacional de Huracanes se publicó el ${stamp(data.outlookIssued)}.`
      )
    );
  }
  if (!inRoutineOutlookSeason(now)) {
    parts.push(
      T(
        lang,
        "From December 1 to May 14 the National Hurricane Center issues no routine Atlantic outlook, only a special one when a disturbance needs it, so the latest can be weeks old.",
        "Del 1 de diciembre al 14 de mayo el Centro Nacional de Huracanes no emite perspectivas rutinarias del Atlántico, solo especiales cuando alguna perturbación lo amerita, así que la más reciente puede tener semanas."
      )
    );
  }
  return parts.join(" ");
}

// NHC classification codes → bilingual labels. Hand dictionary with English
// fallback, same deterministic-translation policy as NWS text elsewhere.
export const NHC_CLASS = {
  TD: ["Tropical Depression", "Depresión tropical"],
  TS: ["Tropical Storm", "Tormenta tropical"],
  HU: ["Hurricane", "Huracán"],
  MH: ["Major Hurricane", "Huracán mayor"],
  STD: ["Subtropical Depression", "Depresión subtropical"],
  STS: ["Subtropical Storm", "Tormenta subtropical"],
  // PTC is POST-tropical: NHC advisories for systems carrying it are headed
  // "Post-Tropical Cyclone <name>". The code NHC uses for a potential tropical
  // cyclone is not documented anywhere checked, so none is mapped; an unmapped
  // code renders as itself rather than as a guessed label.
  PTC: ["Post-tropical Cyclone", "Ciclón postropical"],
  RL: ["Remnant Low", "Baja remanente"],
};
export function tropicsClassLabel(code, lang) {
  const pair = NHC_CLASS[String(code || "").toUpperCase()];
  return pair ? T(lang, pair[0], pair[1]) : String(code || "").toUpperCase() || T(lang, "System", "Sistema");
}

// NHC's CurrentStorms.json reports intensity in KNOTS; advisories quote mph
// rounded to 5, so match that. (movementSpeed's unit isn't clearly documented,
// so we show movement direction only — never guess a unit.)
export const ktToMph = (kt) => (Number.isFinite(Number(kt)) ? Math.round((Number(kt) * 1.15078) / 5) * 5 : null);
export function degToCompass(deg) {
  const d = Number(deg);
  if (!Number.isFinite(d)) return null;
  const pts = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return pts[Math.round((((d % 360) + 360) % 360) / 22.5) % 16];
}

// NHC's Tropical Weather Outlook, which is a SEPARATE product from
// CurrentStorms.json and the reason this file grew a second fetch.
//
// CurrentStorms.json lists named/numbered cyclones only. Areas NHC is watching
// for development — the shaded blobs with formation percentages on the
// graphical outlook — appear ONLY in the TWO. On 2026-08-24 that gap showed
// its teeth: NHC was tracking AL95 (50%) and AL96 at 60% over 7 days while
// this page rendered a green "Nothing active in the Atlantic", because in our
// data model nothing WAS active. Literally true, read as "nothing to watch",
// during peak season, on a hurricane page. Same failure shape as a burn-ban
// page saying "no ban".
//
// The TWO is free-form forecaster prose with no JSON form, so it is parsed
// like the pollen scrape — permissively, and pinned by a test against real
// bulletins (scripts/test-two-parse.mjs).
export const TWO_URL = "https://www.nhc.noaa.gov/xml/TWOAT.xml";

// "* Formation chance through 7 days...medium...60 percent." — also
// "...low...near 0 percent." in a quiet outlook, hence the optional "near".
//
// The category is captured as `[^.]+` between the two dot runs, and that is a
// ReDoS fix rather than a style choice. The original `([a-z ]+?)\s*` paired a
// space-matching capture with a space-matching `\s*`, so on a line that
// ultimately fails to match, the engine could split a run of spaces between
// the two in quadratically many ways — 17ms at 200 spaces, 1424ms at 1600.
// `[^.]` against a literal dot is disjoint, so there is no ambiguous boundary
// and no nested quantifier at all; surrounding spaces are removed with trim()
// where the value is read. Every other adjacency here also pairs disjoint sets
// (\s vs dot, dot vs non-dot, digit vs \s).
const TWO_CHANCE_RE = /Formation chance through\s+(48\s*hours|7\s*days)\s*\.{2,}([^.]+)\.{2,}\s*(?:near\s+)?(\d{1,3})\s*percent/i;

// A disturbance heading: "Central Subtropical Atlantic (AL95):", sometimes
// enumerated ("1. Near the Cabo Verde Islands:"). The basin header
// ("For the North Atlantic...Caribbean Sea and the Gulf of America:") also
// ends in a colon, so it is excluded explicitly, as is anything carrying the
// "..." NHC uses in that header.
//
// The invest number is pulled out AFTERWARDS rather than as an optional group
// inside this pattern. Written as `([^:]{2,89}?)\s*(?:\((AL\d{2})\))?\s*:`
// the lazy capture and the `\s*` beside it both match whitespace, which is
// quadratic backtracking on a non-matching line (CodeQL flags it, correctly).
// `[^:]` against a literal `:` is disjoint, so this form is linear.
//
// The leading class excludes `\s` for the same reason: it sits directly after
// the optional enumerator's `\s*`, and `[^.*]` would otherwise match a space
// too, making that boundary ambiguous. Lines are trimmed before they get here,
// so a heading never begins with whitespace and nothing is lost.
const TWO_HEADING_RE = /^(?:\d+\.\s*)?([^.*\s][^:]{2,119}):$/;
const TWO_INVEST_RE = /\((AL\d{2})\)$/;

// NHC area names are place names: "Central Subtropical Atlantic", "Near the
// Cabo Verde Islands", "Offshore of the Carolinas". Anything outside that
// shape is not a place name, so it is dropped rather than escaped — escaping
// is per-renderer and this string has four consumers, one of which (markdown)
// has no escaper at all.
export function safeAreaName(raw) {
  return String(raw)
    .replace(/[^\p{L}\p{N} '.,\-\/()]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export function parseTwoDisturbances(text) {
  const lines = String(text).split("\n").map((l) => l.trim());
  const found = [];
  let cur = null;
  let prevBlank = true;
  for (const line of lines) {
    if (!line) {
      prevBlank = true;
      continue;
    }
    const chance = line.match(TWO_CHANCE_RE);
    if (chance) {
      // A percentage with no heading above it belongs to nothing — drop it
      // rather than inventing an area for it.
      if (cur) {
        const pct = Number(chance[3]);
        const category = chance[2].trim().toLowerCase();
        if (/48/.test(chance[1])) {
          cur.chance48 = pct;
          cur.category48 = category;
        } else {
          cur.chance7 = pct;
          cur.category7 = category;
        }
      }
      prevBlank = false;
      continue;
    }
    // A heading is ALWAYS preceded by a blank line in a TWO bulletin, and
    // requiring that is what keeps a prose sentence that happens to end in a
    // colon from stealing the percentages that follow it.
    const heading = prevBlank ? line.match(TWO_HEADING_RE) : null;
    prevBlank = false;
    if (!heading) continue;
    const area = heading[1].trim();
    if (/^For the\b/i.test(area) || area.includes("...")) {
      cur = null;
      continue;
    }
    const invest = area.match(TWO_INVEST_RE);
    cur = {
      // Sanitised at the PARSE boundary, not per-renderer. `area` reaches HTML
      // (escaped), markdown (NOT escaped — `- **${d.area}**`), the MCP text
      // block and the JSON API, and only the first of those is protected by
      // esc(). Constraining it once here covers all four. NHC area names are
      // plain English place names, so this allowlist loses nothing real.
      area: safeAreaName(invest ? area.slice(0, invest.index) : area),
      id: invest ? invest[1] : null,
      chance48: null,
      category48: null,
      chance7: null,
      category7: null,
    };
    found.push(cur);
  }
  // A heading with no formation chance under it is not a disturbance — this
  // is what makes a quiet outlook ("Tropical cyclone formation is not expected
  // during the next 7 days.") parse to an empty list rather than to noise.
  return found.filter((d) => d.chance48 != null || d.chance7 != null);
}

// Remove markup until the string stops changing. A single pass is what CodeQL
// calls "incomplete multi-character sanitization": stripping `<a<b>c>` once can
// leave text that is itself markup. Each pass strictly shortens the string, so
// the loop is bounded by its length.
function stripTags(text) {
  let out = String(text);
  for (let prev = null; prev !== out; ) {
    prev = out;
    out = out.replace(/<[^>]*>/g, "");
  }
  return out;
}

// ONE pass, output never rescanned — see the comment in twoTextFromRss for why
// a `.replace().replace()` chain is not equivalent.
const TWO_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#039": "'", nbsp: " " };
function decodeEntitiesOnce(text) {
  return String(text).replace(/&(#0?39|amp|lt|gt|quot|apos|nbsp);/gi, (m, name) => TWO_ENTITIES[name.toLowerCase()] ?? m);
}

// Pull the outlook bulletin out of the RSS envelope. The forecast text lives in
// a CDATA <description> with <br /> line breaks; the channel's own description
// ("National Hurricane Center - Atlantic Tropical Weather Outlook") and the
// NOAA logo item are decoys, so the block is chosen by CONTENT.
export function twoTextFromRss(xml) {
  // Scanned with indexOf rather than /<description>([\s\S]*?)<\/description>/g:
  // `[\s\S]` matches `<` too, so the lazy capture and the closing tag overlap,
  // and the input is an upstream document we do not control. indexOf is linear
  // by construction and there is nothing here a regex was buying.
  const s = String(xml);
  const OPEN = "<description>";
  const CLOSE = "</description>";
  const blocks = [];
  for (let i = 0; ; ) {
    const open = s.indexOf(OPEN, i);
    if (open === -1) break;
    const start = open + OPEN.length;
    const close = s.indexOf(CLOSE, start);
    if (close === -1) break;
    blocks.push(s.slice(start, close));
    i = close + CLOSE.length;
  }
  const raw = blocks.find((b) => /Tropical Weather Outlook/i.test(b) && /NWS National Hurricane Center|Formation chance|not expected/i.test(b));
  if (!raw) return null;
  let out = raw.replace(/^\s*<!\[CDATA\[/, "").replace(/\]\]>\s*$/, "");
  out = out.replace(/<br\s*\/?>/gi, "\n");
  out = stripTags(out);
  // Decode AFTER the first strip and BEFORE the second. A single `.replace`
  // chain (&lt; then &gt; then &amp;) is a staged decode: each stage rescans
  // the previous stage's output, so `&amp;lt;script&amp;gt;` becomes a live
  // `<script>`. That exact bug already bit this repo once in the news pipeline
  // (scripts/test-decode-entities.mjs). decodeEntitiesOnce is a single pass
  // whose output is never rescanned.
  out = decodeEntitiesOnce(out);
  // ...and strip again, because anything that DECODED into markup has only
  // now become markup.
  out = stripTags(out);
  // A TWO bulletin is plain text. No angle bracket in it is meaningful, and a
  // dangling `<script` (no `>`) survives tag-stripping by construction, so the
  // residue goes.
  return out.replace(/[<>]/g, "").replace(/\r/g, "");
}

// Fetch the outlook. Returns [] for a genuinely quiet basin and THROWS on a
// non-200 or an unparseable envelope, so fetchTropics() can tell "NHC says
// nothing is brewing" apart from "we failed to read NHC" — collapsing those
// two into an empty list is exactly how a page starts lying quietly.
export async function fetchTwoDisturbances() {
  const res = await fetch(TWO_URL, { headers: { "User-Agent": "crosbynews.com", Accept: "application/xml" } });
  if (!res.ok) throw new Error(`NHC outlook request failed: ${res.status} ${res.statusText}`);
  const xml = await res.text();
  const text = twoTextFromRss(xml);
  if (!text) throw new Error("NHC outlook had no recognizable bulletin");
  const issued = [...xml.matchAll(/<pubDate>([^<]+)<\/pubDate>/g)].map((m) => m[1].trim()).pop() ?? null;
  const at = issued ? new Date(issued) : null;
  return { disturbances: parseTwoDisturbances(text), outlookIssued: at && !Number.isNaN(at.getTime()) ? at.toISOString() : null };
}

// Fetch active Atlantic systems. Throws on failure so the cron
// aborts-without-writing and the last snapshot survives (the water pattern).
// An empty storms array is a normal, meaningful result — quiet basin.
export async function fetchTropics() {
  const res = await fetch("https://www.nhc.noaa.gov/CurrentStorms.json", {
    headers: { "User-Agent": "crosbynews.com", Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`NHC request failed: ${res.status} ${res.statusText}`);
  const json = await res.json();
  const storms = (json.activeStorms ?? [])
    .filter((s) => String(s.id || "").toLowerCase().startsWith("al"))
    .map((s) => ({
      id: s.id,
      // Same boundary sanitation as area names: tropicsStormLine() puts this
      // straight into markdown, which esc() does not cover.
      name: safeAreaName(s.name),
      classification: String(s.classification || "").toUpperCase(),
      intensityKt: Number.isFinite(Number(s.intensity)) ? Number(s.intensity) : null,
      pressureMb: Number.isFinite(Number(s.pressure)) ? Number(s.pressure) : null,
      lat: typeof s.latitudeNumeric === "number" ? s.latitudeNumeric : null,
      lon: typeof s.longitudeNumeric === "number" ? s.longitudeNumeric : null,
      movementDeg: Number.isFinite(Number(s.movementDir)) ? Number(s.movementDir) : null,
      lastUpdate: s.lastUpdate || null,
      advisoryUrl: s.publicAdvisory?.url || "https://www.nhc.noaa.gov/",
    }));
  // Storms in the OTHER basins, kept as names only. This page is Atlantic-only
  // on purpose, but a reader who checks nhc.noaa.gov sees "...ISELLE NEAR
  // HURRICANE STRENGTH..." and then a Crosby page that mentions nothing, and
  // reasonably concludes the site is broken. It happened. Naming them closes
  // that loop in a way a generic "Atlantic only" disclaimer cannot: the reader
  // can match the name they just saw.
  //
  // Names go through safeAreaName for the same reason area names do — they
  // reach markdown, which has no escaper.
  const otherBasins = (json.activeStorms ?? [])
    .filter((s) => !String(s.id || "").toLowerCase().startsWith("al"))
    .map((s) => safeAreaName(s.name))
    .filter(Boolean);
  // The outlook is fetched in the SAME call so one KV write carries both, and
  // a failure to read it throws rather than writing `disturbances: []` — an
  // empty list has to mean "NHC is watching nothing", never "we couldn't ask".
  const outlook = await fetchTwoDisturbances();
  return { updated: new Date().toISOString(), storms, otherBasins, ...outlook };
}

// Read the cached outlook, self-healing on a cold/malformed entry and
// degrading to an empty shape on total failure (mirrors loadWater).
export async function loadTropics(env) {
  let data = null;
  try {
    data = await env.WEATHER.get(TROPICS_KV_KEY, "json");
  } catch (e) {
    console.error("KV tropics parse failed:", e && e.stack);
  }
  // `!Array.isArray(data.disturbances)` also catches entries written before the
  // outlook shipped, so a legacy snapshot cold-warms into the new shape instead
  // of rendering as "nothing being watched" — which would be the same silent
  // false-negative this feature exists to remove.
  if (!data || !Array.isArray(data.storms) || !Array.isArray(data.disturbances)) {
    try {
      data = await fetchTropics();
      await env.WEATHER.put(TROPICS_KV_KEY, JSON.stringify(data));
    } catch (e) {
      console.error("tropics cold fetch failed:", e && e.stack);
      // `disturbances: null` (not []) so the renderers can say "outlook
      // unavailable" rather than asserting a quiet basin we never confirmed.
      data = { updated: null, storms: [], disturbances: null, outlookIssued: null };
    }
  }
  return data;
}

// One-line storm description shared by the page, the hub strip, and markdown:
// "Hurricane Nadine — 105 mph".
export function tropicsStormLine(s, lang) {
  const mph = ktToMph(s.intensityKt);
  return `${tropicsClassLabel(s.classification, lang)} ${s.name}${mph != null ? `, ${mph} mph` : ""}`;
}

// Formation-chance categories, hand-translated like every other piece of live
// third-party vocabulary on this site. The forecaster PROSE stays in NHC's
// official English (see the note the page renders) — only these fixed labels
// and our own copy are translated.
export const TWO_CATEGORY = {
  low: ["low", "baja"],
  medium: ["medium", "media"],
  high: ["high", "alta"],
};
export function twoCategoryLabel(cat, lang) {
  const pair = TWO_CATEGORY[String(cat || "").toLowerCase()];
  return pair ? T(lang, pair[0], pair[1]) : String(cat || "");
}

// The highest 7-day formation chance NHC currently gives any area, or null
// when there is nothing being watched. `null` disturbances (the outlook could
// not be read) also returns null — callers must not treat that as "quiet".
export function tropicsWatchPeak(disturbances) {
  if (!Array.isArray(disturbances) || !disturbances.length) return null;
  const vals = disturbances.map((d) => (Number.isFinite(d?.chance7) ? d.chance7 : Number.isFinite(d?.chance48) ? d.chance48 : null)).filter((v) => v != null);
  return vals.length ? Math.max(...vals) : null;
}

// Why a storm the reader just saw on nhc.noaa.gov is not on this page. Shared
// by both renderers so they cannot drift.
export function tropicsBasinNote(data, lang) {
  const others = Array.isArray(data?.otherBasins) ? data.otherBasins.filter(Boolean) : [];
  const scope = T(
    lang,
    "Only Atlantic systems appear here.",
    "Aquí solo aparecen los sistemas del Atlántico."
  );
  const why = T(
    lang,
    "Pacific storms form on the other side of Mexico and do not reach Crosby.",
    "Las tormentas del Pacífico se forman al otro lado de México y no llegan a Crosby."
  );
  // No splicing/lower-casing tricks here: "Pacific" is a proper noun and an
  // earlier version produced "pacific storms form on the other side...".
  // Each branch is a whole sentence.
  if (!others.length) {
    return `${scope} ${T(lang, "The National Hurricane Center also tracks the Pacific.", "El Centro Nacional de Huracanes también sigue el Pacífico.")} ${why}`;
  }
  const list =
    others.length === 1
      ? others[0]
      : `${others.slice(0, -1).join(", ")} ${T(lang, "and", "y")} ${others[others.length - 1]}`;
  return `${scope} ${T(lang, `The National Hurricane Center is also tracking ${list} in the Pacific.`, `El Centro Nacional de Huracanes también está siguiendo a ${list} en el Pacífico.`)} ${why}`;
}

// The areas worth putting on the FRONT page: medium chance or better over 7
// days. Every tropical wave off Africa spends a day or two at 10-20%, and a
// homepage banner for each one is noise that teaches people to ignore the
// banner — so the gate lives here, in one place, shared by the HTML hub and
// its markdown twin. /tropics itself lists every area regardless.
export const TROPICS_WATCH_MIN_PCT = 40;
export function tropicsWatchAreas(tropics) {
  const dz = Array.isArray(tropics?.disturbances) ? tropics.disturbances : [];
  return dz.filter((d) => Number.isFinite(d?.chance7) && d.chance7 >= TROPICS_WATCH_MIN_PCT);
}

// "Eastern Tropical Atlantic (AL96) — 60% in 7 days". Shared by the page, the
// hub banner, markdown and MCP so the four cannot drift.
export function tropicsDisturbanceLine(d, lang) {
  const pct = Number.isFinite(d?.chance7) ? d.chance7 : d?.chance48;
  const window = Number.isFinite(d?.chance7) ? T(lang, "in 7 days", "en 7 días") : T(lang, "in 48 hours", "en 48 horas");
  const id = d?.id ? ` (${d.id})` : "";
  return `${d?.area ?? ""}${id}${Number.isFinite(pct) ? `: ${pct}% ${window}` : ""}`;
}

// The same line as HTML, with NHC's English area name marked on a Spanish page.
export function tropicsDisturbanceLineHtml(d, lang) {
  const area = d?.area ?? "";
  return `${area ? inEnglish(lang, esc(area)) : ""}${esc(tropicsDisturbanceLine(d, lang).slice(area.length))}`;
}

// JSON shape served at /api/tropics — the same NHC data behind /tropics.
// An empty `storms` array is the normal quiet-basin state, not an error.
export function apiTropics(data) {
  return {
    basin: "Atlantic",
    source: "NOAA National Hurricane Center (nhc.noaa.gov)",
    updated: data.updated ?? null,
    // Areas NHC is watching for development but has not yet named. `null`
    // means the outlook could not be read — distinct from [], which means NHC
    // is watching nothing. A consumer that conflates them reports a quiet
    // basin during an outage.
    outlookIssued: data.outlookIssued ?? null,
    disturbances: Array.isArray(data.disturbances)
      ? data.disturbances.map((d) => ({
          area: d.area,
          id: d.id,
          chance48Percent: d.chance48,
          chance48Category: d.category48,
          chance7DayPercent: d.chance7,
          chance7DayCategory: d.category7,
        }))
      : null,
    storms: (data.storms ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      classification: s.classification,
      classificationLabel: tropicsClassLabel(s.classification, "en"),
      windMph: ktToMph(s.intensityKt),
      intensityKt: s.intensityKt,
      pressureMb: s.pressureMb,
      lat: s.lat,
      lon: s.lon,
      movementDirection: degToCompass(s.movementDeg),
      lastUpdate: s.lastUpdate,
      advisoryUrl: s.advisoryUrl,
    })),
  };
}

export function tropicsHtml(data, lang, c = {}) {
  const storms = data.storms ?? [];
  const outlookNote = tropicsOutlookNote(data, lang, (iso) => dateStamp(iso, lang), c.now ?? new Date());
  const title = T(lang, "Atlantic Tropical Weather", "Tiempo tropical del Atlántico");
  const desc = T(
    lang,
    "Atlantic tropical storms and hurricanes from the National Hurricane Center, the areas it is watching, and what hurricane season means for Crosby, TX.",
    "Tormentas tropicales y huracanes del Atlántico según el Centro Nacional de Huracanes, las zonas que vigila y qué significa la temporada para Crosby, TX."
  );
  const cards = storms
    .map((s) => {
      const mph = ktToMph(s.intensityKt);
      const compass = degToCompass(s.movementDeg);
      const rows = [];
      if (mph != null) rows.push(`<li><span class="pk-label">${T(lang, "Max sustained winds", "Vientos máximos sostenidos")}</span><span class="pk-val">${mph} mph</span></li>`);
      if (s.pressureMb != null) rows.push(`<li><span class="pk-label">${T(lang, "Central pressure", "Presión central")}</span><span class="pk-val">${esc(s.pressureMb)} mb</span></li>`);
      if (s.lat != null && s.lon != null) rows.push(`<li><span class="pk-label">${T(lang, "Position", "Posición")}</span><span class="pk-val">${Math.abs(s.lat).toFixed(1)}°${s.lat >= 0 ? "N" : "S"}, ${Math.abs(s.lon).toFixed(1)}°${s.lon >= 0 ? "E" : "W"}</span></li>`);
      if (compass) rows.push(`<li><span class="pk-label">${T(lang, "Moving", "Movimiento")}</span><span class="pk-val">${translateDir(compass, lang)}</span></li>`);
      return `      <article class="storm">
        <div class="storm-head">
          <h2>${esc(tropicsClassLabel(s.classification, lang))} ${esc(s.name)}</h2>
        </div>
        <ul class="peek">${rows.join("")}</ul>
        <p class="storm-meta">${s.lastUpdate ? `${T(lang, "NHC update", "Actualización del NHC")}: ${dateStamp(s.lastUpdate, lang)} &middot; ` : ""}<a href="${esc(s.advisoryUrl)}" target="_blank" rel="noopener">${T(lang, "Official NHC advisory", "Aviso oficial del NHC")}</a></p>
      </article>`;
    })
    .join("\n");

  // THREE states, not two. The old binary said "nothing active" whenever
  // CurrentStorms.json was empty, which is how a green all-clear ended up on
  // the page while NHC was watching two areas at 50% and 60%.
  const disturbances = Array.isArray(data.disturbances) ? data.disturbances : null;
  const peak = tropicsWatchPeak(disturbances);
  const panel = (cls, icon, title, sub) =>
    `<div class="status ${cls}" role="status"><span class="status-icon" aria-hidden="true">${icon}</span><div><p class="status-title">${title}</p><p class="status-sub">${sub}</p></div></div>`;

  const status = storms.length
    ? panel(
        "status-storm",
        "&#127744;",
        storms.length === 1 ? esc(tropicsStormLine(storms[0], lang)) : T(lang, `${storms.length} active systems in the Atlantic`, `${storms.length} sistemas activos en el Atlántico`),
        T(lang, "The latest advisory is below. If it threatens Crosby, the local watches and warnings will be on the alerts page.", "El aviso más reciente está abajo. Si amenaza a Crosby, las vigilancias y avisos locales estarán en la página de alertas.")
      )
    : disturbances === null
      ? // The outlook could not be read. We have NOT confirmed a quiet basin,
        // so we must not draw the green panel that says we have.
        panel(
          "status-unknown",
          "&#8212;",
          T(lang, "Outlook unavailable", "Perspectiva no disponible"),
          T(lang, "The National Hurricane Center's outlook could not be read just now, so this page cannot say whether anything is being watched. The NHC's own site will have it.", "No se pudo leer la perspectiva del Centro Nacional de Huracanes en este momento, así que esta página no puede decir si hay algo bajo vigilancia. El sitio del NHC la tiene.")
        )
      : disturbances.length
        ? panel(
            "status-watch",
            "&#128064;",
            disturbances.length === 1
              ? T(lang, "One area is being watched", "Una zona está bajo vigilancia")
              : T(lang, `${disturbances.length} areas are being watched`, `${disturbances.length} zonas están bajo vigilancia`),
            T(
              lang,
              `No named storms right now. The National Hurricane Center gives ${peak != null ? `the most likely of these a ${peak}% chance` : "these a chance"} of forming a tropical cyclone within 7 days. That is a chance of forming. It says nothing yet about where a system would go.`,
              `No hay tormentas con nombre en este momento. El Centro Nacional de Huracanes da ${peak != null ? `a la m\u00e1s probable un ${peak}% de probabilidad` : "a estas una probabilidad"} de formar un cicl\u00f3n tropical en 7 d\u00edas. Es una probabilidad de formaci\u00f3n. Todav\u00eda no dice nada sobre ad\u00f3nde ir\u00eda un sistema.`
            )
          )
        : panel(
            "status-ok",
            "&#10004;",
            T(lang, "Nothing active in the Atlantic", "Nada activo en el Atlántico"),
            T(lang, "The National Hurricane Center has no named storm in the Atlantic and is not watching any area for one. This page checks again about every hour.", "El Centro Nacional de Huracanes no tiene ninguna tormenta con nombre en el Atlántico ni vigila ninguna zona. Esta página vuelve a revisar más o menos cada hora.")
          );

  // The watch cards. Deliberately NOT styled like the storm cards: an area at
  // 40% is not a storm, and giving it the same visual weight would overstate
  // it on a page people read when they are already anxious.
  const watchCards = (disturbances ?? [])
    .map((d) => {
      const rows = [];
      if (Number.isFinite(d.chance48)) rows.push(`<li><span class="pk-label">${T(lang, "Next 48 hours", "Próximas 48 horas")}</span><span class="pk-val">${d.chance48}%${d.category48 ? ` <span class="dz-cat">(${esc(twoCategoryLabel(d.category48, lang))})</span>` : ""}</span></li>`);
      if (Number.isFinite(d.chance7)) rows.push(`<li><span class="pk-label">${T(lang, "Next 7 days", "Próximos 7 días")}</span><span class="pk-val">${d.chance7}%${d.category7 ? ` <span class="dz-cat">(${esc(twoCategoryLabel(d.category7, lang))})</span>` : ""}</span></li>`);
      return `      <article class="dz">
        <h3>${inEnglish(lang, esc(d.area))}${d.id ? ` <span class="dz-id">${esc(d.id)}</span>` : ""}</h3>
        <ul class="peek">${rows.join("")}</ul>
      </article>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="${T(lang, "en", "es-MX")}">
<head>
<meta charset="utf-8">
<title>${esc(title)} &mdash; Crosby, TX &mdash; crosbynews.com</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${canonicalFor("/tropics", lang)}">
${sharedHead(lang)}
<link rel="canonical" href="${canonicalFor("/tropics", lang)}">
${hreflangTags("/tropics")}
${JSONLD_SITE}
<style>${BASE_CSS}
  .status { display:flex; align-items:center; gap:1rem; border-radius:16px; padding:1.2rem 1.4rem; margin-top:0.8rem; color:#fff; }
  .status-icon { font-size:2.4rem; line-height:1; flex:none; }
  .status-title { margin:0; font-size:1.5rem; font-weight:800; line-height:1.1; }
  .status-sub { margin:0.35rem 0 0; font-size:0.98rem; }
  .status-ok { background:linear-gradient(135deg,#15693a,#1e8649); }
  .status-storm { background:linear-gradient(135deg,#6f1fa0,#8e2ec2); }
  /* Amber, not red: an area at 40% is something to be aware of, not a threat.
     Both stops clear 4.5:1 against the white text (6.86 and 4.67), which the
     older panel gradients on this site do not. */
  .status-watch { background:linear-gradient(135deg,#8a4a00,#a86412); }
  .status-unknown { background:linear-gradient(135deg,#5b6470,#6b7585); }
  .watch { display:grid; gap:0.7rem; grid-template-columns:repeat(auto-fill,minmax(260px,1fr)); margin-top:0.9rem; }
  .dz { background:var(--card); border-radius:12px; padding:0.75rem 0.9rem; box-shadow:0 1px 3px rgba(0,0,0,0.07); border-left:5px solid #a86412; }
  .dz h3 { margin:0 0 0.35rem; font-size:1rem; }
  .dz-id { font-size:0.78rem; font-weight:700; color:var(--muted); letter-spacing:0.03em; }
  .dz-cat { color:var(--muted); font-weight:400; }
  .two-note { margin:0.9rem 0 0; font-size:0.9rem; line-height:1.55; }
  /* Directly under the status panel, because that is where a reader who just
     saw a Pacific storm on nhc.noaa.gov looks for it. Muted: it is context,
     not news. */
  .basin-note { margin:0.6rem 0 0; font-size:0.86rem; line-height:1.5; color:var(--muted); }
  .two-prose { margin:0.5rem 0 0; font-size:0.9rem; line-height:1.55; color:var(--muted); white-space:pre-line; }
  .storms { display:grid; gap:0.7rem; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); margin-top:1rem; }
  .storm { background:var(--card); border-radius:12px; padding:0.85rem 1rem; box-shadow:0 1px 3px rgba(0,0,0,0.07); border-left:5px solid #8e2ec2; }
  .storm-head h2 { margin:0 0 0.4rem; font-size:1.05rem; }
  .storm-meta { margin:0.5rem 0 0; font-size:0.82rem; color:var(--muted); }
  .peek { list-style:none; margin:0; padding:0; }
  .peek li { display:flex; justify-content:space-between; gap:0.6rem; padding:0.28rem 0; border-bottom:1px solid var(--line); font-size:0.9rem; }
  .peek li:last-child { border-bottom:none; }
  .pk-label { color:var(--muted); flex:none; }
  .pk-val { text-align:right; }
  .intro { color:var(--muted); margin:0.6rem 0 0; }
  .guide { margin-top:1.6rem; }
  .guide h2 { font-size:1.15rem; }
  .guide p { font-size:0.95rem; line-height:1.55; }
  .guide .links { margin:0.5rem 0 0; padding-left:1.1rem; }
  .guide .links li { margin:0.3rem 0; font-size:0.92rem; }
</style>
</head>
<body>
${topbar("/tropics", lang)}
<main id="main">
  <h1>${esc(title)}</h1>
  <p class="intro">${T(lang, "Tropical storms and hurricanes in the Atlantic, and the areas the National Hurricane Center is watching in case one forms.", "Tormentas tropicales y huracanes en el Atlántico, y las zonas que el Centro Nacional de Huracanes vigila por si se forma uno. Los avisos y nombres de las tormentas aparecen en inglés, como los publica el NHC.")}${data.updated ? ` ${T(lang, "Updated", "Actualizado")} ${dateStamp(data.updated, lang)}.` : ""}</p>
  <div data-nosnippet>
  ${status}
  ${outlookNote ? `<p class="basin-note">${outlookNote}</p>` : ""}
  <p class="basin-note">${esc(tropicsBasinNote(data, lang))}</p>
  ${storms.length ? `<div class="storms">\n${cards}\n  </div>` : ""}
  ${watchCards ? `<section>
    <h2>${T(lang, "Areas being watched", "Zonas bajo vigilancia")}</h2>
    <p class="two-note">${T(lang, "The National Hurricane Center tracks these for possible development before they get a name. A percentage is the chance a tropical cyclone forms at all \u2014 not a track, and not a statement that it would reach Texas.", "El Centro Nacional de Huracanes les da seguimiento por posible desarrollo antes de que reciban un nombre. Un porcentaje es la probabilidad de que se forme un cicl\u00f3n tropical \u2014 no una trayectoria, ni una afirmaci\u00f3n de que llegar\u00eda a Texas.")}</p>
    <div class="watch">
${watchCards}
    </div>
  </section>` : ""}
  </div>
  <section class="guide">
    <h2>${T(lang, "Hurricane season and Crosby", "La temporada de huracanes y Crosby")}</h2>
    <p>${T(
      lang,
      "Atlantic hurricane season runs June 1 through November 30, peaking mid-August to mid-October. Crosby is about 35 miles inland. Storm surge does not reach this far, but hurricanes still hit hard here. What reaches Crosby is flooding from rain (Harvey in 2017 flooded homes along the San Jacinto and Cedar Bayou), damaging wind, tornadoes spun off by landfalling storms, and days-long power outages.",
      "La temporada de huracanes del Atlántico va del 1 de junio al 30 de noviembre, con su pico de mediados de agosto a mediados de octubre. Crosby está a unas 35 millas tierra adentro. La marejada no llega hasta aquí, pero los huracanes sí pegan fuerte. Lo que llega a Crosby es la inundación por lluvia (Harvey en 2017 inundó casas a lo largo del San Jacinto y Cedar Bayou), el viento dañino, los tornados que generan las tormentas al tocar tierra y los apagones de varios días."
    )}</p>
    <p>${T(
      lang,
      "A watch means hurricane or tropical storm conditions are possible within 48 hours, and it is time to finish getting ready. A warning means they are expected within 36 hours. By then you should be ready and following official instructions. When a storm threatens the Texas coast, local watches and warnings for Crosby appear on the alerts page, and river levels are on the water page.",
      "Una vigilancia (watch) significa que las condiciones de huracán o tormenta tropical son posibles dentro de 48 horas, y es momento de terminar los preparativos. Un aviso (warning) significa que se esperan dentro de 36 horas. Para entonces debes estar listo y seguir las instrucciones oficiales. Cuando una tormenta amenaza la costa de Texas, las vigilancias y avisos locales para Crosby aparecen en la página de alertas, y los niveles de los ríos en la página de agua."
    )}</p>
    <ul class="links">
      <li><a href="https://www.nhc.noaa.gov/">${T(lang, "National Hurricane Center", "Centro Nacional de Huracanes")}</a>: ${T(lang, "the official source: outlooks, forecast cones, advisories", "la fuente oficial: pronósticos, conos y avisos")}</li>
      <li><a href="${lang === "es" ? "/es/alerts" : "/alerts"}">${T(lang, "Crosby alerts", "Alertas de Crosby")}</a>: ${T(lang, "local NWS watches and warnings when a storm approaches", "vigilancias y avisos locales del NWS cuando se acerca una tormenta")}</li>
      <li><a href="${lang === "es" ? "/es/water" : "/water"}">${T(lang, "Water levels", "Niveles de agua")}</a>: ${T(lang, "live river and bayou gauges during the rain", "medidores de ríos y arroyos en vivo durante la lluvia")}</li>
      <li><a href="${lang === "es" ? "/es/emergency" : "/emergency"}">${T(lang, "Emergency resources", "Recursos de emergencia")}</a>: ${T(lang, "numbers to save, outage reporting, shelters, evacuation-zone lookup", "números para guardar, reporte de apagones, refugios, zonas de evacuación")}</li>
    </ul>
  </section>
</main>
${footer({ page: "/tropics", lang, source: T(lang, `Tropical data from the NOAA <a href="https://www.nhc.noaa.gov/">National Hurricane Center</a>.`, `Datos tropicales del <a href="https://www.nhc.noaa.gov/">Centro Nacional de Huracanes</a> de NOAA.`) })}
</body>
</html>`;
}

export function tropicsMarkdown(data, lang, c = {}) {
  const storms = data.storms ?? [];
  const outlookNote = tropicsOutlookNote(data, lang, (iso) => `${fullTime(iso, lang)} CT`, c.now ?? new Date());
  const out = [
    `# ${T(lang, "Atlantic Tropical Weather", "Tiempo tropical del Atlántico")}`,
    "",
    `_${T(lang, "Active Atlantic systems and areas under watch from the NOAA National Hurricane Center.", "Sistemas activos y zonas bajo vigilancia según el Centro Nacional de Huracanes de NOAA.")}${data.updated ? ` ${T(lang, "Updated", "Actualizado")} ${fullTime(data.updated, lang)} CT.` : ""}_`,
    "",
  ];
  if (storms.length) {
    for (const s of storms) {
      const mph = ktToMph(s.intensityKt);
      const compass = degToCompass(s.movementDeg);
      out.push(`## ${tropicsClassLabel(s.classification, lang)} ${s.name}`);
      if (mph != null) out.push(`- ${T(lang, "Max sustained winds", "Vientos máximos sostenidos")}: ${mph} mph`);
      if (s.pressureMb != null) out.push(`- ${T(lang, "Central pressure", "Presión central")}: ${s.pressureMb} mb`);
      if (s.lat != null && s.lon != null) out.push(`- ${T(lang, "Position", "Posición")}: ${Math.abs(s.lat).toFixed(1)}°${s.lat >= 0 ? "N" : "S"}, ${Math.abs(s.lon).toFixed(1)}°${s.lon >= 0 ? "E" : "W"}`);
      if (compass) out.push(`- ${T(lang, "Moving", "Movimiento")}: ${translateDir(compass, lang)}`);
      out.push(`- ${T(lang, "Official advisory", "Aviso oficial")}: ${s.advisoryUrl}`, "");
    }
  }
  // Mirrors the HTML three-way exactly (one content model, two renderings):
  // named storms, then areas under watch, then a confirmed-quiet basin, and
  // "unavailable" kept distinct from "quiet".
  if (outlookNote) out.push(`_${outlookNote}_`, "");
  out.push(`_${tropicsBasinNote(data, lang)}_`, "");
  const dz = Array.isArray(data.disturbances) ? data.disturbances : null;
  if (dz === null) {
    out.push(T(lang, "The NHC tropical outlook could not be read just now, so this page cannot confirm whether anything is being watched. Check nhc.noaa.gov directly.", "No se pudo leer la perspectiva tropical del NHC en este momento, así que esta página no puede confirmar si hay algo bajo vigilancia. Consulta nhc.noaa.gov directamente."), "");
  } else if (dz.length) {
    out.push(`## ${T(lang, "Areas being watched", "Zonas bajo vigilancia")}`, "");
    out.push(
      T(
        lang,
        "Tracked by the NHC for possible development before they are named. The percentage is the chance that a tropical cyclone forms at all. It is not a track and does not mean a storm would reach Texas.",
        "Seguidas por el NHC por posible desarrollo antes de recibir nombre. El porcentaje es la probabilidad de que se forme un ciclón tropical. No es una trayectoria ni significa que una tormenta llegaría a Texas."
      ),
      ""
    );
    for (const d of dz) {
      out.push(`- **${d.area}${d.id ? ` (${d.id})` : ""}**`);
      if (Number.isFinite(d.chance48)) out.push(`  - ${T(lang, "Next 48 hours", "Próximas 48 horas")}: ${d.chance48}%${d.category48 ? ` (${twoCategoryLabel(d.category48, lang)})` : ""}`);
      if (Number.isFinite(d.chance7)) out.push(`  - ${T(lang, "Next 7 days", "Próximos 7 días")}: ${d.chance7}%${d.category7 ? ` (${twoCategoryLabel(d.category7, lang)})` : ""}`);
    }
    out.push("");
  } else if (!storms.length) {
    out.push(T(lang, "No named storms and no areas under watch for development in the Atlantic basin right now. ✓", "No hay tormentas con nombre ni zonas bajo vigilancia por posible desarrollo en la cuenca del Atlántico en este momento. ✓"), "");
  }
  out.push(
    `## ${T(lang, "Hurricane season and Crosby", "La temporada de huracanes y Crosby")}`,
    "",
    T(
      lang,
      "Atlantic hurricane season runs June 1 through November 30. Crosby is about 35 miles inland, so storm surge does not reach it. What reaches Crosby is flooding from rain, damaging wind, tornadoes spun off by landfalling storms, and long power outages. A watch means conditions are possible within 48 hours. A warning means they are expected within 36 hours.",
      "La temporada de huracanes del Atlántico va del 1 de junio al 30 de noviembre. Crosby está a unas 35 millas tierra adentro, así que la marejada ciclónica no llega. Lo que sí llega es la inundación por lluvia, el viento dañino, los tornados que generan las tormentas al tocar tierra y los apagones prolongados. Una vigilancia significa que las condiciones son posibles en 48 horas. Un aviso significa que se esperan en 36 horas."
    ),
    "",
    "---",
    `${T(lang, "Source: NOAA National Hurricane Center (nhc.noaa.gov).", "Fuente: Centro Nacional de Huracanes de NOAA (nhc.noaa.gov).")} · [${T(lang, "Alerts", "Alertas")}](${canonicalFor("/alerts", lang)}) · [${T(lang, "Emergency resources", "Recursos de emergencia")}](${canonicalFor("/emergency", lang)}) · [crosbynews.com](${canonicalFor("/", lang)})`
  );
  return out.join("\n");
}
