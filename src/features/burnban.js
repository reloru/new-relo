// Harris County outdoor-burning ban status from the Texas A&M Forest Service.
//
// Burn bans are COUNTYWIDE ONLY — TFS has no sub-county resolution, so this
// page never implies anything finer-grained than "Harris County." TFS's feed
// updates roughly daily (counties report bans as they start and end), and the
// cron reads it every tick so the site adds no delay of its own.
// Worker reachability to gis.tfs.tamu.edu was canary-verified from the
// deployed runtime (200, real body) before this shipped.
//
// SAFETY FRAMING — the reason this page is more than a status flag. "No burn
// ban" is NOT "you may burn": Texas prohibits outdoor burning statewide (30
// TAC 111.201) and then carves out exceptions, so the county's status is one
// condition among several. Two specifics this page must never blur:
//
//   * Household trash. The domestic-waste exception applies only where the
//     local government does NOT provide garbage collection. Crosby has
//     collection, so burning household trash is effectively never allowed
//     here — an earlier draft of this page listed "trash burning" as an
//     example of what a BAN prohibits, which implied the opposite the rest
//     of the year. Don't reintroduce that framing.
//   * Scope. A Harris County ban is issued by the county judge /
//     Commissioners Court and covers the UNINCORPORATED county — which is
//     where Crosby is. Incorporated cities inside the county set their own
//     rules, so "anywhere in the county" is wrong.
//
// The concrete thresholds quoted on the page (wind 6–23 mph, one hour after
// sunrise to one hour before sunset, 300 ft from neighbouring structures,
// the never-burn material list) are the real requirements in 30 TAC 111.219,
// not general advice. Check the rule before editing any of those numbers.

import { T, inEnglish, canonicalFor, hreflangTags, esPath, translateDir } from "../i18n.js";
import { esc, fmt, fullTime, dateStamp } from "../lib/format.js";
import { pop, currentHourly } from "../lib/derived.js";
import { BASE_CSS } from "../assets/base-css.js";
import { topbar, footer } from "../chrome.js";
import { JSONLD_SITE, sharedHead } from "../seo.js";

export const BURNBAN_KV_KEY = "burnban";

// TFS's public ArcGIS FeatureServer, queried for Harris County only. The
// where clause is passed verbatim (unencoded) — canary-verified to work as-is
// from the deployed Worker; encoding it differently is untested.
//
// The counties bordering Harris, from the Census Bureau's county adjacency
// file (county_adjacency2024.txt), fetched in the same query. Shown as a
// short strip; Harris alone decides the page's status.
export const BURNBAN_NEIGHBORS = ["Brazoria", "Chambers", "Fort Bend", "Galveston", "Liberty", "Montgomery", "Waller"];
export const BURNBAN_QUERY_URL =
  "https://gis.tfs.tamu.edu/arcgis/rest/services/EOC/BurnBan/FeatureServer/0/query?" +
  new URLSearchParams({
    where: `County IN (${["Harris", ...BURNBAN_NEIGHBORS].map((c) => `'${c}'`).join(",")})`,
    outFields: "County,BurnBan,StartDate,FIPS",
    returnGeometry: "false",
    f: "json",
  });

export const BURNBAN_OFFICIAL_URL = "https://tfsweb.tamu.edu/wildfire-and-other-disasters/burn-bans-and-information/";
// The Harris County Fire Marshal's Office is the LOCAL authority — TFS only
// tracks and republishes what counties report, and says so in its own
// disclaimer. Anyone acting on this page should end up here.
export const BURNBAN_COUNTY_URL = "https://www.hcfmo.net/Resources/Wildfire-Burn-Bans";
// TCEQ's "Outdoor Burning in Texas" (RG-049) — the statewide rules that apply
// with or without a county ban.
export const BURNBAN_STATE_RULES_URL = "https://www.tceq.texas.gov/goto/rg-049";

// Shared content objects. The site-wide rule is that a page's HTML and
// Markdown render from ONE object so the two cannot drift; these are that
// object for the checklist and FAQ. `path` is an English internal path (each
// renderer localizes it its own way — relative for HTML, absolute for
// Markdown); `url` is an external absolute link.

// What actually has to line up before lighting an outdoor fire near Crosby.
// Ordered so the county status (this page's own subject) comes first and the
// things people forget come last.
//
// Headings are written as INSTRUCTIONS ("Make sure...", "Check..."), not as
// noun labels. "The material is allowed" reads like an assertion the site is
// making on the reader's behalf; "Know what you're allowed to burn" reads
// like the task it actually is. Keep everyday words — no "in force",
// "controls", "permitted under", or anything else nobody says out loud.
export function burnbanChecklist(lang) {
  return [
    {
      h: T(lang, "Make sure there's no county burn ban", "Asegúrate de que no haya prohibición del condado"),
      p: T(
        lang,
        "The status at the top of this page covers unincorporated Harris County, which is where Crosby is.",
        "El estado al inicio de esta página cubre el condado de Harris no incorporado, que es donde está Crosby."
      ),
    },
    {
      h: T(lang, "Check for a Red Flag Warning", "Revisa si hay una alerta de bandera roja"),
      p: T(
        lang,
        "A Red Flag Warning or Fire Weather Watch means fire spreads dangerously fast that day. Any active one shows in the conditions above, and on the alerts page with everything else the National Weather Service has out for Crosby.",
        "Una alerta de bandera roja (Red Flag Warning) o una vigilancia de clima de incendios (Fire Weather Watch) significa que ese día el fuego se propaga peligrosamente rápido. Si hay alguna activa aparece en las condiciones de arriba, y en la página de alertas junto con todo lo demás que el Servicio Meteorológico Nacional tenga vigente para Crosby."
      ),
      path: "/alerts",
      label: T(lang, "See all active alerts", "Ver todas las alertas activas"),
      en: ["Red Flag Warning", "Fire Weather Watch"],
    },
    {
      h: T(lang, "Check the wind and the time of day", "Revisa el viento y la hora del día"),
      p: T(
        lang,
        "Texas only allows burning when the wind is between 6 and 23 mph, and only from an hour after sunrise to an hour before sunset.",
        "Texas solo permite quemar cuando el viento está entre 6 y 23 mph, y únicamente desde una hora después del amanecer hasta una hora antes del atardecer."
      ),
      path: "/weather",
      label: T(lang, "Current conditions", "Condiciones actuales"),
    },
    {
      h: T(lang, "Know what you're allowed to burn", "Infórmate sobre qué puedes quemar"),
      p: T(
        lang,
        "Never burn plastics, tires or rubber, treated lumber, construction debris, chemicals, or heavy oils. Household trash has its own rule, covered in the questions below.",
        "Nunca quemes plásticos, llantas o hule, madera tratada, escombros de construcción, químicos ni aceites pesados. La basura doméstica tiene su propia regla, explicada en las preguntas de abajo."
      ),
      url: BURNBAN_STATE_RULES_URL,
      label: T(lang, "Texas outdoor burning rules", "Reglas de quemas al aire libre de Texas"),
    },
    {
      h: T(lang, "Make sure you can control the fire", "Asegúrate de poder controlar el fuego"),
      p: T(
        lang,
        "Someone stays with the fire until it is completely out, water and hand tools are within reach, and the fire is at least 300 feet from your neighbors' homes.",
        "Alguien se queda con el fuego hasta que se apague por completo, hay agua y herramientas al alcance, y el fuego está al menos a 300 pies de las casas de tus vecinos."
      ),
    },
    {
      h: T(lang, "Check for local restrictions", "Revisa las restricciones locales"),
      p: T(
        lang,
        "An HOA, subdivision, or deed restriction can prohibit burning even when the county hasn't.",
        "Una asociación de vecinos (HOA), un fraccionamiento o una restricción de escritura puede prohibir las quemas aunque el condado no lo haya hecho."
      ),
    },
  ];
}

// The questions this page actually gets asked. Answers stay conservative:
// where the controlling detail lives in a county order we can't read from the
// feed, the answer says so and points at the order rather than guessing.
export function burnbanFaq(lang) {
  return [
    {
      q: T(lang, "What happens if I burn during a ban?", "¿Qué pasa si quemo durante una prohibición?"),
      a: T(
        lang,
        "It is a Class C misdemeanor, with a fine of up to $500. A fire that damages someone else's property can bring more serious charges, up to arson.",
        "Es un delito menor clase C, con una multa de hasta $500. Un fuego que dañe la propiedad de otra persona puede traer cargos más graves, hasta incendio provocado."
      ),
    },
    {
      q: T(lang, "Does “no burn ban” mean I can burn anything?", "¿«Sin prohibición» significa que puedo quemar lo que sea?"),
      a: T(
        lang,
        "No. Texas has its own rules about what you can burn and when, and they apply whether or not the county has a ban in place. A county ban is only one of the conditions. The list above covers the others.",
        "No. Texas tiene sus propias reglas sobre qué puedes quemar y cuándo, y aplican haya o no una prohibición del condado. La prohibición del condado es solo una de las condiciones. La lista de arriba cubre las demás."
      ),
    },
    {
      q: T(lang, "Can you burn trash in Crosby?", "¿Se puede quemar basura en Crosby?"),
      a: T(
        lang,
        "Almost never. Texas lets people burn household trash only where the local government doesn't pick up garbage, and Crosby has collection, so the exception doesn't cover most homes here. Put it out for pickup. This is true with or without a burn ban.",
        "Casi nunca. Texas permite quemar basura doméstica solo donde el gobierno local no recoge la basura, y en Crosby sí hay recolección, así que esa excepción no cubre a la mayoría de las casas de aquí. Sácala para que la recojan. Esto aplica haya o no una prohibición de quemas."
      ),
    },
    {
      q: T(lang, "Is there a separate Crosby burn ban?", "¿Existe una prohibición de quemas propia de Crosby?"),
      a: T(
        lang,
        "No. Crosby is unincorporated, so Harris County's ban is the one that applies here. There is no separate Crosby ban to look up. HOA and deed restrictions are a different matter and can still apply.",
        "No. Crosby no está incorporado, así que la prohibición del condado de Harris es la que aplica aquí. No hay una prohibición aparte para Crosby. Las restricciones de HOA y de escritura son otra cosa y sí pueden aplicar."
      ),
    },
    {
      q: T(lang, "Is this the burn ban for Crosby County?", "¿Esta es la prohibición de quemas del condado de Crosby?"),
      a: T(
        lang,
        "No. This page is for Crosby, the community in Harris County near Houston. Crosby County is a different county in West Texas, next to Lubbock County, and its own commissioners court decides its burn bans. If that's where you are, use the statewide “Texas burn ban map” in the list of sources below.",
        "No. Esta página es para Crosby, la comunidad en el condado de Harris cerca de Houston. El condado de Crosby es otro condado, en el oeste de Texas, junto al condado de Lubbock, y su propia corte de comisionados decide sus prohibiciones de quemas. Si estás allí, usa el «Mapa de prohibiciones de Texas» estatal en la lista de fuentes de abajo."
      ),
    },
    {
      q: T(lang, "What about grills, fire pits, and cooking fires?", "¿Y las parrillas, fogatas y fuegos para cocinar?"),
      a: T(
        lang,
        "Every county writes its ban a little differently, so the exceptions depend on the one currently in place. Harris County's recent bans have still allowed backyard cooking like barbecues, approved ceremonial fires, and fires kept fully inside something that holds in the flames and sparks.",
        "Cada condado redacta su prohibición un poco distinto, así que las excepciones dependen de la que esté vigente. Las prohibiciones recientes del condado de Harris han seguido permitiendo cocinar en el patio, como asados, fogatas ceremoniales aprobadas y fuegos dentro de algo que contenga por completo las llamas y las chispas."
      ),
    },
    {
      q: T(lang, "What if a fire gets away from me?", "¿Qué hago si un fuego se sale de control?"),
      a: T(
        lang,
        "Call 911 right away. A grass fire with wind behind it moves faster than a person can run, so do not chase it. Before you light anything, have a charged garden hose or filled buckets within reach and a rake or shovel to pull fuel away from the edge.",
        "Llama al 911 de inmediato. Un incendio de pasto empujado por el viento avanza más rápido de lo que una persona puede correr, así que no lo persigas. Antes de encender algo, ten a la mano una manguera con agua o cubetas llenas y un rastrillo o pala para retirar el combustible del borde."
      ),
    },
  ];
}

// NWS event names that mean "conditions are dangerous for fire". Matched
// against the alert's `event` only — the free-form body stays untouched
// official English and is never parsed for meaning.
export const FIRE_WEATHER_RE = /red flag warning|fire weather watch|extreme fire danger/i;

// Live fire-weather context for the burn-ban page, from the same NWS cache
// every weather page uses.
//
// ASYMMETRIC BY DESIGN, and this is the whole point: this block may tell a
// reader that something is NOT permitted — wind outside the 6–23 mph window
// the state rule requires, or an active Red Flag Warning — but it must NEVER
// signal that burning IS permitted. "Wind is fine" would be read as
// permission, and legality here depends on the county order, the material,
// the time of day, and local restrictions that no weather feed can see.
// Only ever add negative signals to this function.
//
// Returns null when there is nothing to say, so the strip self-hides rather
// than rendering an empty shell — and a weather-cache failure degrades the
// burn-ban page to exactly what it was before this existed.
export function burnbanFireWeather(weather, lang) {
  const now = currentHourly(weather);
  const alerts = (weather?.alerts ?? [])
    .filter((a) => FIRE_WEATHER_RE.test(String(a?.event ?? "")))
    // Event names are official NWS text and stay in English in both languages,
    // the same policy the alerts page follows.
    .map((a) => String(a.event));
  if (!now && !alerts.length) return null;

  const rows = [];
  const nums = (s) => (String(s ?? "").match(/\d+/g) ?? []).map(Number);
  const windNums = nums(now?.windSpeed);
  const gustNums = nums(now?.windGust);

  if (now?.windSpeed) {
    const dir = now.windDirection ? ` ${translateDir(now.windDirection, lang)}` : "";
    rows.push([T(lang, "Wind", "Viento"), `${now.windSpeed}${dir}`]);
  }
  if (gustNums.length) rows.push([T(lang, "Gusts", "Rachas"), `${Math.max(...gustNums)} mph`]);
  const rh = now?.relativeHumidity?.value;
  if (typeof rh === "number") rows.push([T(lang, "Humidity", "Humedad"), `${Math.round(rh)}%`]);
  if (now) rows.push([T(lang, "Rain chance", "Prob. de lluvia"), `${pop(now)}%`]);

  // The only verdicts allowed, both negative. A range that straddles a
  // boundary ("5 to 10 mph") deliberately produces NO note — we flag it only
  // when the whole range is outside what the rule permits.
  let windNote = "";
  if (windNums.length && Math.max(...windNums) < 6) {
    windNote = T(
      lang,
      "Wind is below the 6 mph minimum Texas requires for outdoor burning.",
      "El viento está por debajo del mínimo de 6 mph que Texas exige para quemar al aire libre."
    );
  } else if (windNums.length && Math.min(...windNums) > 23) {
    windNote = T(
      lang,
      "Wind is above the 23 mph maximum Texas allows for outdoor burning.",
      "El viento supera el máximo de 23 mph que Texas permite para quemar al aire libre."
    );
  } else if (gustNums.length && Math.max(...gustNums) > 23) {
    windNote = T(
      lang,
      "Gusts are above the 23 mph maximum Texas allows for outdoor burning.",
      "Las rachas superan el máximo de 23 mph que Texas permite para quemar al aire libre."
    );
  }

  return { rows, alerts, windNote };
}

// The paragraph that opens the "Before you burn" section. It HEADS that
// section rather than floating under the status panel, where it read as a
// detached cut-out and left the checklist it refers to looking unrelated.
//
// Wording note: an earlier version said Texas "restricts outdoor burning
// statewide whether or not a ban is in effect", which people read as a
// standing never-burn-anything order. Texas has RULES that always apply —
// about what you may burn and when — which is a different claim. Keep it that
// way. `<strong>` is the only markup allowed here; the Markdown view swaps it
// for `**`, so anything richer would leak tags into the text rendering.
export function burnbanLead(data, lang) {
  return data?.status === "Yes"
    ? T(
        lang,
        "<strong>A burn ban is in effect, so no outdoor burning for now.</strong> Once it is lifted, check each of these before you light anything.",
        "<strong>Hay una prohibición de quemas vigente, así que por ahora no se puede quemar al aire libre.</strong> Cuando se levante, revisa cada uno de estos puntos antes de encender algo."
      )
    : T(
        lang,
        "<strong>No burn ban does not by itself mean you can burn.</strong> Texas has its own rules about what you may burn and when, and they apply even when the county has no ban. The day's weather matters too. Check each of these first.",
        "<strong>Que no haya prohibición no significa automáticamente que puedas quemar.</strong> Texas tiene sus propias reglas sobre qué puedes quemar y cuándo, y aplican aunque el condado no haya emitido una prohibición. El clima del día también importa. Revisa primero cada uno de estos puntos."
      );
}

// The statewide burn-ban map and the drought map are LINKED, never embedded.
// Embedding either would need an origin proxy (the CSP allows no external
// image host) and would also pull in the Drought Monitor's reproduction
// attribution requirement — neither of which is worth it for a graphic that
// is statewide on a Harris-County page.
export const BURNBAN_MAP_URL = "https://tfsfrp.tamu.edu/wildfires/DecBan.png";
export const BURNBAN_DROUGHT_URL = "https://droughtmonitor.unl.edu/CurrentMap/StateDroughtMonitor.aspx?fips_48201";

// A findable resources list rather than a run-on row of links: this is a page
// people arrive at mid-decision, and the official sources are the thing they
// most often need to leave for. Ours first (they're one click and already
// local), then the authorities, then the reference maps.
export function burnbanResources(lang) {
  return [
    {
      path: "/alerts",
      label: T(lang, "Crosby weather alerts", "Alertas meteorológicas de Crosby"),
      note: T(lang, "Red Flag Warnings and every other active NWS alert for Crosby.", "Alertas de bandera roja y todas las demás alertas activas del NWS para Crosby."),
    },
    {
      path: "/weather",
      label: T(lang, "Crosby conditions and forecast", "Condiciones y pronóstico de Crosby"),
      note: T(lang, "Wind, humidity, and the rest of today's weather.", "Viento, humedad y el resto del clima de hoy."),
    },
    {
      path: "/emergency",
      label: T(lang, "Emergency resources", "Recursos de emergencia"),
      note: T(lang, "Who to call, including for a fire that gets away from you.", "A quién llamar, incluso si un fuego se sale de control."),
    },
    {
      url: BURNBAN_COUNTY_URL,
      label: T(lang, "Harris County Fire Marshal: burn bans", "Jefe de Bomberos del Condado de Harris: prohibiciones"),
      note: T(lang, "The local authority: the ban itself and its exceptions.", "La autoridad local: la prohibición y sus excepciones."),
    },
    {
      url: BURNBAN_STATE_RULES_URL,
      label: T(lang, "TCEQ: Outdoor Burning in Texas", "TCEQ: Quemas al aire libre en Texas"),
      note: T(lang, "The statewide rules on what may be burned, and when.", "Las reglas estatales sobre qué se puede quemar y cuándo."),
    },
    {
      url: BURNBAN_OFFICIAL_URL,
      label: T(lang, "Texas A&M Forest Service: burn bans", "Servicio Forestal de Texas A&M: prohibiciones"),
      note: T(lang, "Where this page's status comes from.", "De donde proviene el estado de esta página."),
    },
    {
      url: BURNBAN_MAP_URL,
      label: T(lang, "Texas burn ban map", "Mapa de prohibiciones de Texas"),
      note: T(lang, "Every county's current status, statewide.", "El estado actual de cada condado, en todo el estado."),
    },
  ];
}

// Fetch Harris County's current ban status. Throws on a non-200, on the
// error-shaped body ArcGIS can return with a 200 status for a malformed
// query, on a response missing the Harris County row, or on a BurnBan value
// that isn't "Yes"/"No" — so the cron aborts-without-writing and the last
// good status survives (the tropics/water pattern).
export async function fetchBurnBan() {
  const res = await fetch(BURNBAN_QUERY_URL, { headers: { "User-Agent": "crosbynews.com", Accept: "application/json" } });
  if (!res.ok) throw new Error(`TFS burn ban request failed: ${res.status} ${res.statusText}`);
  const json = await res.json();
  if (json.error) throw new Error(`TFS burn ban query error: ${JSON.stringify(json.error)}`);
  const byCounty = (name) => (json.features ?? []).find((f) => String(f.attributes?.County ?? "").trim() === name)?.attributes;
  const attrs = byCounty("Harris");
  if (!attrs) throw new Error("TFS burn ban response had no Harris County feature");
  // BurnBan is a STRING ("Yes"/"No"), not a boolean.
  const status = String(attrs.BurnBan ?? "").trim();
  if (status !== "Yes" && status !== "No") throw new Error(`TFS burn ban returned an unrecognized status: ${JSON.stringify(attrs.BurnBan)}`);
  // StartDate is epoch MILLISECONDS (or null when there's no active ban), not ISO.
  const startDate = Number.isFinite(attrs.StartDate) ? new Date(attrs.StartDate).toISOString() : null;
  // A neighbor's missing row or unrecognized value drops that county from the
  // strip rather than failing the fetch: Harris's status must not go stale
  // over a neighbor.
  const neighbors = BURNBAN_NEIGHBORS.flatMap((county) => {
    const s = String(byCounty(county)?.BurnBan ?? "").trim();
    return s === "Yes" || s === "No" ? [{ county, status: s }] : [];
  });
  return { updated: new Date().toISOString(), status, startDate, neighbors };
}

// The Harris County Fire Marshal's Office announces a lift on its homepage
// before the Forest Service map catches up (2026-11-16: lifted that day, still
// on the map the next morning). Its homepage carries the lift as text, in a
// sentence and in the graphic's alt text:
//   "the burn ban in unincorporated Harris County was lifted November 16, 2026"
//   "the burn ban in unincorporated Harris County has been lifted, effective
//    November 16, 2026"
// parseHcfmoLift() returns the latest such date as YYYY-MM-DD, or null. A
// newer dated announcement of a ban on the same page (approved, issued,
// enacted, in effect, in place) cancels it, so a stale slide cannot outlive a
// new ban. It is only ever used to confirm a lift the map has not shown yet:
// see applyHcfmoLift().
export const HCFMO_HOME_URL = "https://www.hcfmo.net/";
const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const DATE_RE = "((?:January|February|March|April|May|June|July|August|September|October|November|December) \\d{1,2}, \\d{4}|\\d{1,2}/\\d{1,2}/\\d{4})";
const isoDay = (s) => {
  let m = /^(\w+) (\d{1,2}), (\d{4})$/.exec(s);
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
};
export function parseHcfmoLift(html) {
  const text = String(html ?? "")
    .replace(/<[^>]*\balt="([^"]*)"[^>]*>/gi, " $1 ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ");
  const latest = (re) => [...text.matchAll(re)].map((m) => isoDay(m[1])).filter(Boolean).sort().at(-1) ?? null;
  const lift = latest(new RegExp(`burn ban in unincorporated Harris County (?:was|has been) lifted,? (?:effective |on )?${DATE_RE}`, "gi"));
  if (!lift) return null;
  const ban = [
    latest(new RegExp(`(?:approves|approved|issues|issued|enacted|enacts) (?:a |the )?(?:countywide )?burn ban[^.]{0,80}?${DATE_RE}`, "gi")),
    latest(new RegExp(`burn ban (?:is )?(?:now )?in (?:effect|place)[^.]{0,80}?${DATE_RE}`, "gi")),
  ].filter(Boolean).sort().at(-1);
  return ban && ban > lift ? null : lift;
}
export async function fetchHcfmoLift() {
  const res = await fetch(HCFMO_HOME_URL, { headers: { "User-Agent": "crosbynews.com", Accept: "text/html" } });
  if (!res.ok) throw new Error(`Fire Marshal homepage request failed: ${res.status}`);
  return parseHcfmoLift(await res.text());
}
// Apply a Fire Marshal's lift to a fresh map reading. Only ever turns "Yes"
// into "No", only when the map dates the ban's start, and only for a lift on
// or after that start, so an old announcement can never hide a new ban. The
// map's own reading is kept beside it (mapStatus, mapStartDate).
export function applyHcfmoLift(tfs, liftDay) {
  if (tfs?.status !== "Yes" || !tfs.startDate || !liftDay) return tfs;
  const start = new Date(tfs.startDate).toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  if (liftDay < start) return tfs;
  return { ...tfs, status: "No", startDate: null, mapStatus: "Yes", mapStartDate: tfs.startDate, liftedBy: { day: liftDay, url: HCFMO_HOME_URL } };
}

// The neighbor strip's two lists, or null when the cached entry has none
// (written before neighbors were fetched, or every row was unusable).
export function burnbanNeighbors(data) {
  const n = Array.isArray(data?.neighbors) ? data.neighbors : [];
  if (!n.length) return null;
  return { banned: n.filter((x) => x.status === "Yes").map((x) => x.county), clear: n.filter((x) => x.status === "No").map((x) => x.county) };
}

const neighborLines = (nb, lang) =>
  [
    nb.banned.length ? [T(lang, "Burn ban", "Con prohibición de quemas"), nb.banned.join(", ")] : null,
    nb.clear.length ? [T(lang, "No burn ban", "Sin prohibición"), nb.clear.join(", ")] : null,
  ].filter(Boolean);

// Merge a fresh observation onto the previous cached entry, carrying the
// status-history stamps forward. Pure and separate from the fetch so the cron
// and the cold-warm path share one definition (and so it is testable without
// a network or a KV).
//
// Two DIFFERENT stamps, and conflating them would make the page lie:
//
//   trackingSince — the first observation we ever recorded. Never moves.
//   statusSince   — the first observation of the CURRENT status. Moves only
//                   when the status actually flips.
//
// When they are equal we have never witnessed a change, so all we can honestly
// say is "unchanged for as long as we have been looking" — NOT "no ban since
// <date>", which would imply a ban ended that day. `burnbanSince()` below is
// what encodes that distinction; don't render statusSince without it.
//
// Entries written before this shipped have neither stamp. Feeding such an
// entry through here yields statusSince === trackingSince === now, i.e. "no
// observed history yet", which is the correct and honest degradation.
export function burnbanHistory(prev, next) {
  const prevStatus = prev?.status === "Yes" || prev?.status === "No" ? prev.status : null;
  // A lift the Fire Marshal's Office announced stays named once the map
  // catches up, for as long as there is no ban: the map's flip is not the day
  // the ban ended.
  const keptLift = next.status === "No" && !next.liftedBy && prevStatus === "No" && prev?.liftedBy ? { liftedBy: prev.liftedBy } : {};
  return {
    ...next,
    ...keptLift,
    // Carried forward only when the status is genuinely unchanged.
    statusSince: prevStatus === next.status && prev?.statusSince ? prev.statusSince : next.updated,
    trackingSince: prev?.trackingSince ?? next.updated,
  };
}

// Read the cached status, self-healing on a cold/malformed entry and
// degrading to an unknown-status shape on total failure (mirrors loadTropics).
// --- ban history (D1 burnban_periods) ------------------------------------------
//
// Every ban the record holds, newest first: the ones the cron saw start and
// end, and the earlier ones entered by hand from the county's releases
// (scripts/seed-burnban-periods.mjs). Rendered on /burn-ban/history
// (burnban-history.js). null means "could not read", which that page turns
// into a 502; [] means "none recorded".
export async function loadBurnBanPeriods(env) {
  if (!env?.DB) return null;
  try {
    return (await env.DB.prepare("SELECT started, ended, start_source, end_source, note, url, end_url, end_unknown, ended_by FROM burnban_periods ORDER BY started DESC").all()).results || [];
  } catch (e) {
    console.error("burn-ban history read failed:", e && e.stack);
    return null;
  }
}

const banDay = (day, lang) => new Date(`${day}T12:00:00Z`).toLocaleDateString(lang === "es" ? "es-MX" : "en-US", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" });
const banDays = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
// The outlet + link a hand-entered note gives for one end of a ban:
// "Start as reported by X (url)" or "Lift date ... as reported by X (url)".
const reportedBy = (note, lead) => {
  const m = String(note || "").match(new RegExp(`${lead}.*?reported by ([^(]+?) \\((https?:\\/\\/[^)\\s]+)\\)`));
  return m ? { outlet: m[1].trim(), url: m[2] } : null;
};

export function banHistoryRows(periods, lang) {
  return (periods || []).map((p) => {
    const start = banDay(p.started, lang);
    // A past ban no source dates the end of is "not found", or "by <day>" when
    // a source bounds it. Only a row without either is the open ban.
    const end = p.ended
      ? banDay(p.ended, lang)
      : p.end_unknown
        ? p.ended_by
          ? T(lang, `By ${banDay(p.ended_by, lang)}`, `Antes del ${banDay(p.ended_by, lang)}`)
          : T(lang, "Not found", "No encontrada")
        : T(lang, "in effect", "vigente");
    const length = p.ended ? T(lang, `${banDays(p.started, p.ended)} days`, `${banDays(p.started, p.ended)} días`) : "";
    const court = T(lang, "Commissioners Court record", "registro de la Corte de Comisionados");
    const fmo = T(lang, "Fire Marshal's Office announcement", "anuncio de la Oficina del Jefe de Bomberos");
    const startNews = p.start_source === "news" ? reportedBy(p.note, "Start") : null;
    const startSrc =
      p.start_source === "order" ? { text: court, url: p.url }
      : p.start_source === "fmo" ? { text: fmo, url: p.url }
      : startNews ? { text: T(lang, `as reported by ${startNews.outlet}`, `según ${startNews.outlet}`), url: startNews.url }
      : p.start_source === "tfs" ? { text: T(lang, "Texas A&M Forest Service start date", "fecha de inicio del Servicio Forestal de Texas A&M"), url: null }
      : { text: T(lang, "first seen by this site", "primera vez visto por este sitio"), url: null };
    const news = p.end_source === "news" ? reportedBy(p.note, "Lift date") : null;
    const endSrc =
      !p.ended && !p.end_unknown ? null
      : news ? { text: T(lang, `as reported by ${news.outlet}`, `según ${news.outlet}`), url: news.url }
      : p.end_source === "observed" ? { text: T(lang, "first seen lifted by this site", "visto levantado por este sitio"), url: null }
      : p.end_source === "order" ? { text: court, url: p.end_url }
      : p.end_source === "fmo" ? { text: fmo, url: p.end_url }
      : null;
    return { start, end, length, startSrc, endSrc };
  });
}

export function banHistoryNote(lang) {
  return T(
    lang,
    "Every ban Harris County Commissioners Court adopted since February 2021, when its records go online, is listed. Earlier bans come from the Fire Marshal's Office's releases and from news reports. \"Not found\" marks an end no source dates, and \"By\" the latest day a source allows. A 2003 ban has been reported, but no source found dates it.",
    "Aparece cada prohibición que la Corte de Comisionados del condado de Harris adoptó desde febrero de 2021, cuando sus registros están en línea. Las anteriores vienen de los comunicados de la Oficina del Jefe de Bomberos y de reportes de prensa. «No encontrada» marca un fin que ninguna fuente fecha, y «Antes del» el último día que una fuente permite. Se ha reportado una prohibición en 2003, pero ninguna fuente encontrada la fecha."
  );
}

export async function loadBurnBan(env) {
  let data = null;
  try {
    data = await env.WEATHER.get(BURNBAN_KV_KEY, "json");
  } catch (e) {
    console.error("KV burnban parse failed:", e && e.stack);
  }
  if (!data || (data.status !== "Yes" && data.status !== "No")) {
    try {
      // The unusable entry is still passed as `prev`: a malformed value can
      // legitimately carry a trackingSince worth preserving, and
      // burnbanHistory ignores its status.
      const warmed = burnbanHistory(data, await fetchBurnBan());
      await env.WEATHER.put(BURNBAN_KV_KEY, JSON.stringify(warmed));
      data = warmed;
    } catch (e) {
      console.error("burnban cold fetch failed:", e && e.stack);
      data = { updated: null, status: null, startDate: null, statusSince: null, trackingSince: null };
    }
  }
  return data;
}

// The one-line status-history sentence, or "" when we can't say anything
// honest. This is the whole point of tracking two stamps:
//
//   * An active ban prefers TFS's own startDate — that is authoritative, not
//     an inference from our polling.
//   * "No ban" only claims a date when we ACTUALLY WITNESSED the change
//     (statusSince > trackingSince). Otherwise it says "since we began
//     tracking", because "no ban since <date>" would otherwise read as "a ban
//     ended that day" when really that is just when we started looking.
//
// Resolution is bounded by the refresh cadence, so the wording says "in our
// checks" rather than asserting the exact hour a county order changed.
export function burnbanSince(data, lang) {
  if (data?.status !== "Yes" && data?.status !== "No") return "";
  const d = (iso) => fmt(iso, { dateStyle: "long" }, lang);
  if (data.status === "Yes") {
    if (data.startDate) return T(lang, `In effect since ${d(data.startDate)}.`, `Vigente desde el ${d(data.startDate)}.`);
    if (data.statusSince && data.statusSince !== data.trackingSince) {
      return T(lang, `First seen in this site's checks on ${d(data.statusSince)}.`, `Visto por primera vez en las verificaciones de este sitio el ${d(data.statusSince)}.`);
    }
    return "";
  }
  if (data.liftedBy?.day) {
    const day = d(`${data.liftedBy.day}T12:00:00Z`);
    return data.mapStatus === "Yes"
      ? T(
          lang,
          `Lifted by the Harris County Fire Marshal's Office on ${day}. The Texas A&M Forest Service map still lists a ban.`,
          `Levantada por la Oficina del Jefe de Bomberos del condado de Harris el ${day}. El mapa del Servicio Forestal de Texas A&M todavía muestra una prohibición.`
        )
      : T(lang, `Lifted by the Harris County Fire Marshal's Office on ${day}.`, `Levantada por la Oficina del Jefe de Bomberos del condado de Harris el ${day}.`);
  }
  if (!data.statusSince) return "";
  return data.statusSince === data.trackingSince
    ? T(
        lang,
        `No ban in any check since this site began tracking on ${d(data.trackingSince)}.`,
        `Sin prohibición en ninguna verificación desde que este sitio empezó a monitorear el ${d(data.trackingSince)}.`
      )
    : T(
        lang,
        `No ban reported in this site's checks since ${d(data.statusSince)}.`,
        `Sin prohibición reportada en las verificaciones de este sitio desde el ${d(data.statusSince)}.`
      );
}

// JSON shape served at /api/burn-ban. `lastChecked` names the same instant
// as the cached `updated` field — the timestamp is internal-convention-named
// (matching every other feature's cache stamp, which cron.js's throttle gate
// and /api/health's change-fingerprinting both key on) but reads clearer to
// an API/MCP consumer as "when did we last check this."
export function apiBurnBan(data) {
  return {
    county: "Harris",
    source: data.liftedBy ? "Harris County Fire Marshal's Office (hcfmo.net), ahead of the Texas A&M Forest Service map" : "Texas A&M Forest Service (tfsweb.tamu.edu)",
    status: data.status ?? null,
    // Present only while the Fire Marshal's Office has announced a lift the
    // Forest Service map does not show yet: the map's own reading, and the day
    // and page of the announcement.
    ...(data.liftedBy ? { mapStatus: data.mapStatus ?? null, mapStartDate: data.mapStartDate ?? null, liftedBy: data.liftedBy } : {}),
    startDate: data.startDate ?? null,
    // When we FIRST OBSERVED the current status. Read it against
    // trackingSince: equal values mean we have never witnessed a change, so
    // this is just when we started looking — not a transition date.
    statusSince: data.statusSince ?? null,
    trackingSince: data.trackingSince ?? null,
    lastChecked: data.updated ?? null,
    officialUrl: BURNBAN_OFFICIAL_URL,
  };
}

export function burnbanHtml(data, lang, weather) {
  const title = T(lang, "Harris County Burn Ban Status", "Estado de la prohibición de quemas del condado de Harris");
  const desc = T(
    lang,
    "Is there a burn ban in Harris County, TX? Outdoor-burning ban status for unincorporated Harris County, including Crosby, from the Texas A&M Forest Service.",
    "¿Hay prohibición de quemas en el condado de Harris, TX? Estado para el área no incorporada, que incluye a Crosby, según el Servicio Forestal de Texas A&M."
  );
  const lk = (p) => (lang === "es" ? esPath(p) : p);

  const known = data.status === "Yes" || data.status === "No";
  const status = !known
    ? `<div class="status status-unknown" role="status"><span class="status-icon" aria-hidden="true">&#10067;</span><div><p class="status-title">${T(lang, "Status unavailable", "Estado no disponible")}</p><p class="status-sub">${T(lang, "The Texas A&M Forest Service feed didn't return a status on the last check. Check with the Harris County Fire Marshal's Office below.", "El feed del Servicio Forestal de Texas A&M no devolvió un estado en la última verificación. Consulta con la Oficina del Jefe de Bomberos del Condado de Harris abajo.")}</p></div></div>`
    : data.status === "Yes"
      ? `<div class="status status-ban" role="status"><span class="status-icon" aria-hidden="true">&#128293;</span><div><p class="status-title">${T(lang, "Burn ban in effect", "Prohibición de quemas vigente")}</p><p class="status-sub">${T(lang, "Outdoor burning is prohibited in unincorporated Harris County, which includes Crosby.", "Está prohibido quemar al aire libre en el condado de Harris no incorporado, que incluye a Crosby.")}</p></div></div>`
      : `<div class="status status-ok" role="status"><span class="status-icon" aria-hidden="true">&#10004;</span><div><p class="status-title">${T(lang, "No burn ban in Harris County", "Sin prohibición de quemas en el condado de Harris")}</p><p class="status-sub">${T(lang, "The Texas A&M Forest Service is not reporting an active outdoor-burning ban for Harris County right now.", "El Servicio Forestal de Texas A&M no reporta una prohibición de quemas activa para el condado de Harris en este momento.")}</p></div></div>`;

  // Freshness, directly under the status panel and ahead of the history line.
  // It used to be a trailing clause on the long intro sentence
  // ("...rechecked about every 12 hours. Checked 1:15 AM CT.") — easy to miss
  // on a page people read mid-decision, when "is this still true right now"
  // is the first question. Same bold/--ink treatment as .since so the two
  // read as one voice.
  const checkedLine = data.updated ? `<p class="checked">${T(lang, "Checked", "Verificado")} ${dateStamp(data.updated, lang)}.</p>` : "";

  // Sits directly under the status panel: "how long has this been true" is a
  // trust signal in a way "we checked at 12:25 AM" is not.
  const since = burnbanSince(data, lang);
  const sinceLine = since ? `<p class="since">${esc(since)}</p>` : "";

  const lead = burnbanLead(data, lang);

  // Sits between the county status and the checklist: it is the live input to
  // checklist items 2 and 3, and it keeps the page worth reloading on a day
  // when the county status hasn't moved.
  const fw = burnbanFireWeather(weather, lang);
  const fwBlock = fw
    ? `<section class="fw" data-nosnippet>
    <h2>${T(lang, "Right now in Crosby", "Ahora mismo en Crosby")}</h2>
    ${fw.alerts.length ? `<p class="fw-alert">${esc(fw.alerts.join(", "))}. <a href="${lk("/alerts")}">${T(lang, "Read the alert", "Leer la alerta")}</a></p>` : ""}
    ${fw.rows.length ? `<ul class="peek">${fw.rows.map(([k, v]) => `<li><span class="pk-label">${esc(k)}</span><span class="pk-val">${esc(v)}</span></li>`).join("")}</ul>` : ""}
    ${fw.windNote ? `<p class="fw-note">${esc(fw.windNote)}</p>` : ""}
  </section>`
    : "";

  const nb = burnbanNeighbors(data);
  const nbBlock = nb
    ? `<section class="nb" data-nosnippet>
    <h2>${T(lang, "Neighboring counties", "Condados vecinos")}</h2>
    ${neighborLines(nb, lang).map(([k, v]) => `<p><strong>${esc(k)}:</strong> ${esc(v)}</p>`).join("\n    ")}
  </section>`
    : "";

  const checklist = burnbanChecklist(lang)
    .map((c) => {
      const href = c.path ? lk(c.path) : c.url;
      const link = href ? ` <a href="${esc(href)}">${esc(c.label)}</a>` : "";
      const p = lang === "es" ? (c.en ?? []).reduce((t, term) => t.replace(`(${esc(term)})`, `(${inEnglish(lang, esc(term))})`), esc(c.p)) : esc(c.p);
      return `      <li><h3>${esc(c.h)}</h3><p>${p}${link}</p></li>`;
    })
    .join("\n");

  const faq = burnbanFaq(lang)
    .map((f) => `      <details class="faq"><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`)
    .join("\n");

  const resources = burnbanResources(lang)
    .map((r) => `      <li><a href="${esc(r.path ? lk(r.path) : r.url)}">${esc(r.label)}</a><span class="link-note">${esc(r.note)}</span></li>`)
    .join("\n");

  return `<!DOCTYPE html>
<html lang="${T(lang, "en", "es-MX")}">
<head>
<meta charset="utf-8">
<title>${T(lang, `${esc(title)} &mdash; Crosby, TX`, "Prohibición de quemas del condado de Harris")} &mdash; crosbynews.com</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${canonicalFor("/burn-ban", lang)}">
${sharedHead(lang)}
<link rel="canonical" href="${canonicalFor("/burn-ban", lang)}">
${hreflangTags("/burn-ban")}
${JSONLD_SITE}
<style>${BASE_CSS}
  .status { display:flex; align-items:center; gap:1rem; border-radius:16px; padding:1.2rem 1.4rem; margin-top:0.8rem; color:#fff; }
  .status-icon { font-size:2.4rem; line-height:1; flex:none; }
  .status-title { margin:0; font-size:1.5rem; font-weight:800; line-height:1.1; }
  .status-sub { margin:0.35rem 0 0; font-size:0.98rem; }
  .status-ok { background:linear-gradient(135deg,#15693a,#1e8649); }
  .status-ban { background:linear-gradient(135deg,#b3400d,#c15416); }
  .status-unknown { background:linear-gradient(135deg,#5b6470,#6b7585); }
  .intro { color:var(--muted); margin:0.6rem 0 0; }
  .fw { margin-top:1.4rem; }
  .fw h2 { font-size:1.15rem; margin:0 0 0.3rem; }
  .fw-alert { margin:0.4rem 0; padding:0.6rem 0.8rem; background:#fff4f3; border-left:5px solid #c0392b; border-radius:8px; font-weight:700; font-size:0.95rem; }
  .fw-alert a { color:var(--link); }
  @media (prefers-color-scheme: dark) { .fw-alert { background:#2a1715; } }
  .fw-note { margin:0.5rem 0 0; font-size:0.9rem; font-weight:600; color:var(--ink); }
  .nb { margin-top:1.4rem; }
  .nb p { margin:0.25rem 0; }
  .peek { list-style:none; margin:0.4rem 0 0; padding:0; }
  .peek li { display:flex; justify-content:space-between; gap:0.6rem; padding:0.28rem 0; border-bottom:1px solid var(--line); font-size:0.9rem; }
  .peek li:last-child { border-bottom:none; }
  .pk-label { color:var(--muted); flex:none; }
  .pk-val { text-align:right; }
  .checked { margin:0.55rem 0 0; font-size:0.92rem; font-weight:600; color:var(--ink); }
  .since { margin:0.3rem 0 0; font-size:0.92rem; font-weight:600; color:var(--ink); }
  /* Deliberately NOT a boxed callout: as a bordered card under the status
     panel this read as a detached cut-out, and the checklist it introduces
     looked unrelated. It is the section's opening paragraph now. */
  .lead-note { margin:0.3rem 0 0.2rem; font-size:0.98rem; line-height:1.6; }
  .check { list-style:none; margin:0.7rem 0 0; padding:0; display:grid; gap:0.5rem; }
  .check li { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:0.65rem 0.85rem; }
  .check h3 { margin:0 0 0.2rem; font-size:0.98rem; }
  .check p { margin:0; font-size:0.9rem; color:var(--muted); line-height:1.5; }
  .check a { color:var(--link); }
  /* Bordered so it reads as something you can open. Unstyled <details> gave
     no affordance beyond the marker and people missed that these expand. */
  .faq { margin-top:0.5rem; font-size:0.95rem; background:var(--card); border:1px solid var(--line); border-radius:10px; padding:0.6rem 0.85rem; }
  .faq summary { cursor:pointer; font-weight:600; }
  .faq[open] summary { margin-bottom:0.2rem; }
  .faq p { margin:0.4rem 0 0.1rem; color:var(--muted); line-height:1.55; }
  .res, .more { margin-top:1.6rem; }
  .more h2 { font-size:1.15rem; }
  .res h2 { font-size:1.15rem; }
  /* Rows, not bullets. As "link &mdash; note" on one 0.92rem line this was eight
     same-coloured links stacked with nothing between them — no way to scan for
     the one you wanted. The label now carries the colour and the weight, the
     note drops to --muted underneath it, and a rule separates each row. */
  .links { list-style:none; margin:0.7rem 0 0; padding:0; }
  .links li { padding:0.7rem 0; border-top:1px solid var(--line); }
  .links li:first-child { border-top:none; padding-top:0.2rem; }
  .links a { font-weight:600; font-size:1rem; }
  .link-note { display:block; margin-top:0.2rem; font-size:0.88rem; line-height:1.45; color:var(--muted); }
  .guide { margin-top:1.6rem; }
  .guide h2 { font-size:1.15rem; }
  .guide p { font-size:0.95rem; line-height:1.55; }
</style>
</head>
<body>
${topbar("/burn-ban", lang)}
<main id="main">
  <h1>${esc(title)}</h1>
  <p class="intro">${T(lang, "Whether outdoor burning is banned in unincorporated Harris County, which includes Crosby. The status follows the Texas A&M Forest Service's statewide map, or the Harris County Fire Marshal's Office when it announces a lift before the map shows it.", "Si está prohibido quemar al aire libre en la parte no incorporada del condado de Harris, que incluye a Crosby. El estado sigue el mapa estatal del Servicio Forestal de Texas A&M, o a la Oficina del Jefe de Bomberos del condado de Harris cuando anuncia que se levantó antes de que el mapa lo muestre.")}</p>
  ${status}
  ${checkedLine}
  ${sinceLine}
  ${fwBlock}
  ${nbBlock}
  <section>
    <h2>${T(lang, "Before you burn", "Antes de quemar")}</h2>
    <p class="lead-note">${lead}</p>
    <div data-nosnippet>
      <ul class="check">
${checklist}
      </ul>
    </div>
  </section>
  <section class="guide" data-nosnippet>
    <h2>${T(lang, "Common questions", "Preguntas comunes")}</h2>
${faq}
  </section>
  <section class="more">
    <h2>${T(lang, "Past burn bans", "Prohibiciones anteriores")}</h2>
    <p><a href="${lk("/burn-ban/history")}">${T(lang, "Every past Harris County burn ban, with its sources", "Cada prohibición de quemas anterior del condado de Harris, con sus fuentes")}</a></p>
  </section>
  <section class="res">
    <h2>${T(lang, "Official sources and related pages", "Fuentes oficiales y páginas relacionadas")}</h2>
    <ul class="links">
${resources}
    </ul>
  </section>
</main>
${footer({ page: "/burn-ban", lang, source: T(lang, `Burn ban data from the <a href="https://tfsweb.tamu.edu/">Texas A&amp;M Forest Service</a> and the <a href="https://www.hcfmo.net/">Harris County Fire Marshal's Office</a>.`, `Datos de prohibición de quemas del <a href="https://tfsweb.tamu.edu/">Servicio Forestal de Texas A&amp;M</a> y de la <a href="https://www.hcfmo.net/">Oficina del Jefe de Bomberos del condado de Harris</a>.`) })}
</body>
</html>`;
}

export function burnbanMarkdown(data, lang, weather) {
  const known = data.status === "Yes" || data.status === "No";
  const out = [
    `# ${T(lang, "Harris County Burn Ban Status", "Estado de la prohibición de quemas del condado de Harris")}`,
    "",
    `_${T(lang, "Outdoor-burning ban status for unincorporated Harris County, TX — which includes Crosby — from the Texas A&M Forest Service, rechecked every 15 minutes.", "Estado de la prohibición de quemas al aire libre para el condado de Harris, TX no incorporado — que incluye a Crosby — según el Servicio Forestal de Texas A&M, revisado cada 15 minutos.")}_`,
    "",
  ];
  // Pulled out of the intro sentence and made its own bold line, matching the
  // HTML view — freshness was easy to miss as a trailing clause on a long
  // sentence, on a page read mid-decision.
  if (data.updated) out.push(`**${T(lang, "Checked", "Verificado")} ${fullTime(data.updated, lang)} CT.**`, "");
  // One shared renderer for the status-history sentence, so the HTML and
  // Markdown views cannot disagree about what we can honestly claim.
  const since = burnbanSince(data, lang);
  const lead = burnbanLead(data, lang);
  if (!known) {
    out.push(T(lang, "Status unavailable from the last check. Check with the Harris County Fire Marshal's Office (linked below).", "Estado no disponible en la última verificación. Consulta con la Oficina del Jefe de Bomberos del Condado de Harris (enlace abajo)."), "");
  } else if (data.status === "Yes") {
    out.push(
      `${T(lang, "**Burn ban in effect.** Outdoor burning is prohibited in unincorporated Harris County, which includes Crosby.", "**Prohibición de quemas vigente.** Está prohibido quemar al aire libre en el condado de Harris no incorporado, que incluye a Crosby.")}${since ? ` ${since}` : ""}`,
      ""
    );
  } else {
    out.push(
      `${T(lang, "**No burn ban in Harris County right now.** ✓", "**Sin prohibición de quemas en el condado de Harris en este momento.** ✓")}${since ? ` ${since}` : ""}`,
      ""
    );
  }
  const fw = burnbanFireWeather(weather, lang);
  if (fw) {
    out.push(`## ${T(lang, "Right now in Crosby", "Ahora mismo en Crosby")}`, "");
    if (fw.alerts.length) out.push(`**⚠️ ${fw.alerts.join(" · ")}** — [${T(lang, "see alerts", "ver alertas")}](${canonicalFor("/alerts", lang)})`, "");
    for (const [k, v] of fw.rows) out.push(`- ${k}: ${v}`);
    if (fw.windNote) out.push("", `**${fw.windNote}**`);
    out.push("");
  }
  const nb = burnbanNeighbors(data);
  if (nb) {
    out.push(`## ${T(lang, "Neighboring counties", "Condados vecinos")}`, "");
    for (const [k, v] of neighborLines(nb, lang)) out.push(`- **${k}:** ${v}`);
    out.push("");
  }
  // Same lead paragraph the HTML view opens this section with — one source,
  // so the two can't drift.
  out.push(`## ${T(lang, "Before you burn", "Antes de quemar")}`, "", lead.replace(/<\/?strong>/g, "**"), "");
  for (const c of burnbanChecklist(lang)) {
    const href = c.path ? canonicalFor(c.path, lang) : c.url;
    out.push(`- **${c.h}** — ${c.p}${href ? ` [${c.label}](${href})` : ""}`);
  }
  out.push(
    "",
    `## ${T(lang, "Common questions", "Preguntas comunes")}`,
    ""
  );
  for (const f of burnbanFaq(lang)) out.push(`### ${f.q}`, "", f.a, "");
  out.push(`## ${T(lang, "Past burn bans", "Prohibiciones anteriores")}`, "", `[${T(lang, "Every past Harris County burn ban, with its sources", "Cada prohibición de quemas anterior del condado de Harris, con sus fuentes")}](${canonicalFor("/burn-ban/history", lang)})`, "");
  out.push(`## ${T(lang, "Official sources and related pages", "Fuentes oficiales y páginas relacionadas")}`, "");
  for (const r of burnbanResources(lang)) {
    out.push(`- [${r.label}](${r.path ? canonicalFor(r.path, lang) : r.url}) — ${r.note}`);
  }
  out.push(
    "",
    "---",
    `${T(lang, "Source: Texas A&M Forest Service (tfsweb.tamu.edu), which tracks what counties report — it is not the issuing authority.", "Fuente: Servicio Forestal de Texas A&M (tfsweb.tamu.edu), que sigue lo que reportan los condados — no es la autoridad que emite la orden.")} · [crosbynews.com](${canonicalFor("/", lang)})`
  );
  return out.join("\n");
}
