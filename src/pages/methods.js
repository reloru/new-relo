// /methods — how each number on the site is obtained, and its limits.
//
// Static. It explains methods and points at the page where each number lives;
// it deliberately restates no count, list or cadence that another module owns
// (gauges, tools, feeds), so it cannot drift from them. The page-specific
// method notes on /history and the gauge pages carry the computed details.

import { T, canonicalFor, hreflangTags, esPath } from "../i18n.js";
import { esc } from "../lib/format.js";
import { BASE_CSS } from "../assets/base-css.js";
import { topbar, footer, linkRow } from "../chrome.js";
import { JSONLD_SITE, sharedHead } from "../seo.js";
import { SITE } from "../config.js";
import { RAIN_POP_MIN } from "../features/weather.js";
import { RAIN_MAX_15MIN } from "../features/rain.js";

const PATH = "/methods";

// Each section: heading, paragraphs, and the page(s) it describes. Text is
// plain (escaped on output); `pages` are English paths.
const SECTIONS = [
  {
    id: "rules",
    h: ["Rules every number follows", "Reglas que sigue cada cifra"],
    p: [
      ["Every value comes from a named public source or from this site's own readings of one. Nothing is estimated, smoothed or filled in: a gap in a source is a gap here.", "Cada valor viene de una fuente pública nombrada o de las lecturas que este sitio hace de ella. Nada se estima, suaviza ni rellena: un hueco en la fuente es un hueco aquí."],
      ["Times are Central time and carry the date they refer to. No page counts time relative to now, because a copy of the page read later would be wrong.", "Las horas están en hora del centro y llevan la fecha a la que se refieren. Ninguna página cuenta el tiempo respecto a ahora, porque una copia de la página leída más tarde estaría equivocada."],
      ["Counts in the record (warnings, crests, bans) are computed from the database each time a page is requested, so a new entry appears without anyone editing the page.", "Los conteos del registro (avisos, crestas, prohibiciones) se calculan desde la base de datos cada vez que se pide una página, así que una entrada nueva aparece sin que nadie edite la página."],
      ["On the Spanish pages, short forecast phrases go through a hand-written dictionary. National Weather Service forecast discussions, alert text and NOAA's flood-impact statements stay in their official English: no machine translation of safety information.", "En las páginas en español, las frases cortas del pronóstico pasan por un diccionario escrito a mano. Las descripciones del pronóstico, el texto de las alertas del Servicio Meteorológico Nacional y las descripciones de impacto de NOAA quedan en su inglés oficial: nada de traducción automática de información de seguridad."],
    ],
  },
  {
    id: "weather",
    h: ["Weather, forecast and alerts", "Clima, pronóstico y alertas"],
    pages: ["/weather", "/hourly", "/alerts"],
    p: [
      ["From the U.S. National Weather Service's public API for Crosby's coordinates (29.9119, -95.0608). The site keeps the latest copy and refreshes it on a schedule; each page shows when it was last refreshed.", "Del API público del Servicio Meteorológico Nacional de EE. UU. para las coordenadas de Crosby (29.9119, -95.0608). El sitio guarda la copia más reciente y la actualiza periódicamente; cada página muestra cuándo se actualizó."],
      ["The temperature at the top of the weather page is NWS's forecast for the hour that covers the current time, not a thermometer reading. NWS lists hours from when it made the forecast, which can be an hour or more behind the clock, so the site picks the hour by the time.", "La temperatura en la parte superior de la página del clima es el pronóstico del NWS para la hora que abarca el momento actual, no la lectura de un termómetro. El NWS lista las horas desde que hizo el pronóstico, que puede ir una hora o más atrás del reloj, así que el sitio elige la hora por el reloj."],
      ["\"Feels like\" is the heat index or the wind chill, worked out with NWS's own formulas from the forecast temperature, humidity and wind. The hourly strip shows it only when some hour feels noticeably different from the air temperature. On the front page it sits beside the temperature when the current hour feels noticeably different, and in the Today card when the highest value forecast for the rest of the day is 3° or more above the day's high. Phone apps use their own formulas and can read a few degrees apart.", "La \"sensación térmica\" es el índice de calor o la sensación por viento, calculados con las fórmulas del propio NWS a partir de la temperatura, la humedad y el viento del pronóstico. La franja por hora la muestra solo cuando alguna hora se siente notablemente distinta a la temperatura del aire. En la portada aparece junto a la temperatura cuando la hora actual se siente notablemente distinta, y en la tarjeta Hoy cuando el valor más alto previsto para lo que resta del día supera la máxima del día por 3° o más. Las apps del teléfono usan sus propias fórmulas y pueden variar unos grados."],
      [`A chance of rain is NWS's probability of precipitation: the chance that at least 0.01 inch falls at a given spot in Crosby during that hour or period. "Rain in the forecast" lists every period NWS words as rain, showers, thunderstorms, drizzle, sleet or snow, or gives a chance of ${RAIN_POP_MIN}% or more. The wording counts because NWS writes "slight chance" for some periods it scores just under ${RAIN_POP_MIN}%.`, `La probabilidad de lluvia es la probabilidad de precipitación del NWS: la probabilidad de que caiga al menos 0.01 pulgada en un punto dado de Crosby durante esa hora o periodo. "Lluvia en el pronóstico" lista cada periodo que el NWS describe con lluvia, chubascos, tormentas, llovizna, aguanieve o nieve, o con una probabilidad de ${RAIN_POP_MIN}% o más. La descripción cuenta porque el NWS escribe "ligera probabilidad" en algunos periodos que califica justo debajo de ${RAIN_POP_MIN}%.`],
      ["Active alerts are the ones NWS lists for Crosby's point. This site is not an alerting service: rely on official warnings, a weather radio or Wireless Emergency Alerts.", "Las alertas activas son las que el NWS lista para el punto de Crosby. Este sitio no es un servicio de alertas: confía en los avisos oficiales, un radio meteorológico o las Alertas Inalámbricas de Emergencia."],
    ],
  },
  {
    id: "water",
    h: ["River levels and flood history", "Niveles de ríos e historial de inundaciones"],
    pages: ["/water"],
    p: [
      ["Readings, flood stages and flood categories come from NOAA's National Water Prediction Service, the source NWS uses for river gauges. The category badge is NWS's own; the site never classifies a level itself.", "Las lecturas, etapas y categorías de inundación vienen del Servicio Nacional de Predicción de Agua de NOAA, la fuente que usa el NWS para los medidores. La categoría es la del NWS; el sitio nunca clasifica un nivel por su cuenta."],
      ["Each gauge's flood-history page lists the historic crests NOAA publishes, measured against today's flood stages (and says so, because stages change). Crests NOAA marks as on an older gauge datum are listed apart and never compared. Where USGS publishes a year's peak flow on a crest's date, it is shown beside NOAA's. The site's own daily highs and lows come from its regular readings. River flood warnings for a gauge come from the National Weather Service's own flood products, which name the gauge; those from before this site began filing them come from the Iowa Environmental Mesonet's archive of NWS products.", "La página de historial de cada medidor lista las crestas históricas que publica NOAA, comparadas con las etapas de inundación de hoy (y lo dice, porque las etapas cambian). Las crestas que NOAA marca con un datum anterior se listan aparte y nunca se comparan. Cuando el USGS publica el caudal máximo de un año en la fecha de una cresta, se muestra junto al de NOAA. Los máximos y mínimos diarios propios del sitio vienen de sus lecturas periódicas. Los avisos de inundación fluvial de un medidor vienen de los propios productos de inundación del Servicio Meteorológico Nacional, que nombran el medidor; los anteriores a que este sitio empezara a registrarlos vienen del archivo de productos del NWS del Iowa Environmental Mesonet."],
    ],
  },
  {
    id: "rain",
    h: ["Measured rain", "Lluvia medida"],
    pages: ["/rain"],
    p: [
      ["Rain is measured every 15 minutes by the U.S. Geological Survey's weather station at the Lake Houston dam, about 5 miles west of Crosby. Every total is the sum of those 15-minute amounts. Rain varies over short distances, so Crosby can get more or less than the dam.", "La lluvia la mide cada 15 minutos la estación meteorológica del Servicio Geológico de EE. UU. en la presa de Lake Houston, a unos 8 km al oeste de Crosby. Cada total es la suma de esas cantidades de 15 minutos. La lluvia varía en distancias cortas, así que en Crosby puede caer más o menos que en la presa."],
      ["USGS marks recent readings provisional and can revise them after review; the site re-reads recent weeks each day so the revisions are picked up. A 15-minute amount over " + RAIN_MAX_15MIN + " inches is treated as a sensor error and left out.", "El USGS marca las lecturas recientes como provisionales y puede revisarlas; el sitio vuelve a leer las últimas semanas cada día para recoger las revisiones. Una cantidad de más de " + RAIN_MAX_15MIN + " pulgadas en 15 minutos se trata como error del sensor y se omite."],
      ["Each amount counts toward the 15 minutes that end at its time stamp, so the reading stamped midnight closes the day before. A whole day holds 96 readings (92 on the spring-forward Sunday, 100 on the fall-back Sunday), and the day in progress should hold one for every 15 minutes since midnight. A day or total short of its readings is marked incomplete, since it may be low; a day with no readings says so and is never shown as dry.", "Cada cantidad cuenta para los 15 minutos que terminan en su hora, así que la lectura de medianoche cierra el día anterior. Un día completo tiene 96 lecturas (92 el domingo del cambio al horario de verano, 100 el domingo del regreso), y el día en curso debe tener una por cada 15 minutos desde la medianoche. Un día o total al que le faltan lecturas se marca como incompleto, porque puede ser bajo; un día sin lecturas lo dice y nunca se muestra seco."],
      ["The last 24 hours end at the latest reading. The last 7 days are today so far and the six days before it. A month or year so far runs from its first day to the latest reading. A rain day is a day with at least 0.01 inch.", "Las últimas 24 horas terminan en la lectura más reciente. Los últimos 7 días son lo que va de hoy y los seis días anteriores. Un mes o año hasta ahora va de su primer día a la lectura más reciente. Un día de lluvia es un día con al menos 0.01 pulgada."],
    ],
  },
  {
    id: "samples",
    h: ["Water samples", "Muestras de agua"],
    pages: ["/fishing", "/water"],
    p: [
      ["E. coli, dissolved oxygen and clarity (Secchi depth) come from water samples the Texas Commission on Environmental Quality takes at its monitoring stations near Crosby, as the Water Quality Portal publishes them. They are dated results published months after the sample, shown with their sample dates and never as current conditions. Units are TCEQ's own; E. coli published as a count rather than an MPN is marked and kept apart.", "El E. coli, el oxígeno disuelto y la claridad (profundidad Secchi) vienen de muestras de agua que toma la Comisión de Calidad Ambiental de Texas en sus estaciones de monitoreo cerca de Crosby, tal como las publica el Water Quality Portal. Son resultados fechados, publicados meses después de la muestra, que se muestran con su fecha y nunca como condiciones actuales. Las unidades son las de la TCEQ; el E. coli publicado como conteo en vez de NMP se marca y se muestra aparte."],
      ["Where TCEQ published several results for one measure on the same day without saying what separates them, the range is shown. On some days TCEQ published several oxygen values from one sampling activity, with a count of readings (96 or 144) that suggests a meter left in the water for a day; nothing labels what each value is, so that day's oxygen is left out entirely rather than guessed, and the day's E. coli and clarity are kept. The results are not compared with Texas water-quality standards.", "Cuando la TCEQ publicó varios resultados de una medida el mismo día sin decir qué los distingue, se muestra el rango. Algunos días la TCEQ publicó varios valores de oxígeno de una misma actividad de muestreo, con un conteo de lecturas (96 o 144) que sugiere un medidor dejado en el agua un día; nada indica qué es cada valor, así que el oxígeno de ese día se omite por completo en vez de adivinarlo, y se conservan el E. coli y la claridad del día. Los resultados no se comparan con las normas de calidad del agua de Texas."],
      ["Oxygen can differ with depth, and the portal does not say at what depth each reading was taken. The portal publishes results as plain numbers, without less-than or greater-than flags, so a value at the edge of a lab method's range is shown as published.", "El oxígeno puede variar con la profundidad, y el portal no dice a qué profundidad se tomó cada lectura. El portal publica los resultados como números simples, sin indicadores de menor que o mayor que, así que un valor en el límite del rango de un método de laboratorio se muestra tal como se publicó."],
    ],
  },
  {
    id: "history",
    h: ["Warning history", "Historial de avisos"],
    pages: ["/history"],
    p: [
      ["Warnings NWS draws as a polygon (tornado, severe thunderstorm, flash flood) count when the polygon contained Crosby, from October 1, 2007, the day polygons became the official warned area. Zone products count for the forecast zone that contains Crosby, whose boundaries have been redrawn. County watches cover all of Harris County.", "Los avisos que el NWS traza como polígono (tornado, tormenta severa, inundación repentina) cuentan cuando el polígono contenía a Crosby, desde el 1 de octubre de 2007, el día en que los polígonos se volvieron el área oficial del aviso. Los productos por zona cuentan para la zona de pronóstico que contiene a Crosby, cuyos límites se han redibujado. Las vigilancias del condado cubren todo el condado de Harris."],
      ["Events before this site began recording come from the Iowa Environmental Mesonet's archive of NWS products (Iowa State University). Since then the site files the alerts it receives, and river flood warnings from NWS's own flood products, which name each river gauge.", "Los eventos anteriores al inicio del registro del sitio provienen del archivo de productos del NWS del Iowa Environmental Mesonet (Universidad Estatal de Iowa). Desde entonces el sitio registra las alertas que recibe, y los avisos de inundación fluvial a partir de los propios productos de inundación del NWS, que nombran cada medidor."],
    ],
  },
  {
    id: "air",
    h: ["Air quality and UV", "Calidad del aire y UV"],
    pages: ["/air", "/uv", "/weather"],
    p: [
      ["The air-quality index is measured by EPA/AirNow monitors for the Houston reporting area that includes Crosby. Crosby has no monitor of its own, so each pollutant is read from the nearest monitor reporting it, some miles away; the air quality page names each one. When AirNow is not reporting, a modeled index for Crosby's coordinates from Open-Meteo is shown instead and labeled \"modeled\" wherever it appears.", "El índice de calidad del aire lo miden los monitores de EPA/AirNow para el área de reporte de Houston que incluye a Crosby. Crosby no tiene monitor propio, así que cada contaminante se toma del monitor más cercano que lo reporta, a algunas millas; la página de calidad del aire nombra cada uno. Cuando AirNow no reporta, se muestra en su lugar un índice modelado de Open-Meteo para las coordenadas de Crosby, marcado como \"modelado\" donde aparece."],
      ["The UV index is EPA's forecast for Crosby's ZIP code. The weather page shows the day's forecast peak, and tomorrow's once today's daytime forecast has passed; the UV page shows that day hour by hour, with the EPA's guidance for each band. When EPA's hourly product is unavailable, the site shows uvindexapi.com's hourly forecast instead, rounded to whole numbers, and names it wherever it appears; uvindexapi.com says its data comes from NOAA. If that is unavailable too, the site shows EPA's daily peak when it is for today; otherwise OpenUV.io's hourly forecast, on the site's pages only, since its terms do not allow passing it on. OpenUV.io calculates UV for a clear sky, from the sun's angle and NASA satellite ozone data, and leaves clouds to the app using it; the site lowers each hour for the National Weather Service's forecast sky cover with the factors OpenUV.io publishes (89% of the clear-sky value at 20 to 70% cover, 73% at 70 to 90%, 31% above that), and when that forecast is unavailable it shows the clear-sky numbers and says so; and last, EPA's daily peak for the date it was issued.", "El índice UV es el pronóstico de la EPA para el código postal de Crosby. La página del clima muestra el pico previsto del día, y el de mañana cuando ya pasó el pronóstico diurno de hoy; la página UV muestra ese día hora por hora, con la guía de la EPA para cada banda. Cuando el producto por hora de la EPA no está disponible, el sitio muestra en su lugar el pronóstico por hora de uvindexapi.com, redondeado a números enteros, y lo nombra donde aparece; uvindexapi.com dice que sus datos provienen de la NOAA. Si tampoco está disponible, el sitio muestra el pico diario de la EPA cuando es de hoy; si no, el pronóstico por hora de OpenUV.io, solo en las páginas del sitio, ya que sus términos no permiten compartirlo. OpenUV.io calcula el UV para un cielo despejado, a partir del ángulo del sol y datos de ozono de satélites de la NASA, y deja las nubes a la aplicación que lo usa; el sitio reduce cada hora según la nubosidad pronosticada por el Servicio Meteorológico Nacional con los factores que publica OpenUV.io (89% del valor de cielo despejado con 20 a 70% de nubosidad, 73% con 70 a 90%, 31% por encima), y cuando ese pronóstico no está disponible muestra las cifras de cielo despejado y lo dice; y por último, el pico diario de la EPA para la fecha en que se emitió."],
    ],
  },
  {
    id: "pollen",
    h: ["Pollen and mold", "Polen y moho"],
    pages: ["/pollen", "/weather"],
    p: [["The Houston Health Department's measured count, published weekday mornings, on the National Allergy Bureau scale. It is a real measurement for the Houston area, not a forecast; weekends and holidays carry the last count, and the weather page names its day. The weather page's pollen row is the highest of the tree, weed and grass categories; mold is its own row.", "El conteo medido del Departamento de Salud de Houston, publicado las mañanas entre semana, en la escala del National Allergy Bureau. Es una medición real para el área de Houston, no un pronóstico; los fines de semana y feriados muestran el último conteo, y la página del clima dice de qué día es. La fila de polen de la página del clima es la categoría más alta entre árboles, malezas y pastos; el moho tiene su propia fila."]],
  },
  {
    id: "burn-ban",
    h: ["Burn bans", "Prohibiciones de quemas"],
    pages: ["/burn-ban"],
    p: [["Current status follows the Texas A&M Forest Service's statewide map, to which counties report; the Forest Service does not issue the ban. While the map shows a ban, the site also reads the Harris County Fire Marshal's Office homepage: a lift the office has announced, dated on or after the map's start date, is shown ahead of the map, and the page says the map still lists the ban. Past bans are dated from Harris County Commissioners Court records, which are online from February 2021. Where the court's records hold no vote ending a ban, the end date is the one the Harris County Fire Marshal's Office announced, cited directly or through the news outlet that reported it. Before 2021 the dates come from the Harris County Fire Marshal's Office's own releases and from news reports, and a ban is listed only when they date both its start and its end; the Fire Marshal's Office lifted some of those bans itself, without a court vote. Each row links its sources.", "El estado actual sigue el mapa estatal del Servicio Forestal de Texas A&M, al que reportan los condados; el Servicio Forestal no emite la prohibición. Mientras el mapa muestra una prohibición, el sitio también lee la página principal de la Oficina del Jefe de Bomberos del condado de Harris: un levantamiento que la oficina anunció, con fecha igual o posterior al inicio que da el mapa, se muestra antes que el mapa, y la página dice que el mapa todavía muestra la prohibición. Las prohibiciones anteriores se fechan con los registros de la Corte de Comisionados del condado de Harris, disponibles en línea desde febrero de 2021. Cuando los registros de la corte no contienen una votación que terminara una prohibición, la fecha de fin es la que anunció la Oficina del Jefe de Bomberos del condado de Harris, citada directamente o a través del medio que la reportó. Antes de 2021 las fechas vienen de los comunicados de la Oficina del Jefe de Bomberos del condado de Harris y de reportes de prensa, y una prohibición aparece solo cuando fechan su inicio y su fin; la Oficina del Jefe de Bomberos levantó algunas de esas prohibiciones por su cuenta, sin votación de la corte. Cada fila enlaza sus fuentes."]],
  },
  {
    id: "tropics",
    h: ["Tropics, traffic, fishing waters", "Trópicos, tráfico, aguas de pesca"],
    pages: ["/tropics", "/traffic", "/fishing"],
    p: [
      ["Storms and the areas being watched come from the National Hurricane Center; the page says \"nothing active\" only when it could read both.", "Las tormentas y las áreas en vigilancia vienen del Centro Nacional de Huracanes; la página dice \"nada activo\" solo cuando pudo leer ambas."],
      ["Road incidents and lane closures come from Houston TranStar; fishing-water conditions from U.S. Geological Survey monitoring stations.", "Los incidentes viales y cierres de carriles vienen de Houston TranStar; las condiciones de las aguas de pesca, de estaciones de monitoreo del Servicio Geológico de EE. UU."],
    ],
  },
  {
    id: "school",
    h: ["School calendar and news", "Calendario escolar y noticias"],
    pages: ["/calendar", "/news"],
    p: [
      ["The school calendar is Crosby ISD's public feed. Key dates are picked out by tested title patterns (no school, breaks, early release, grading periods); a date the district has not posted is not listed.", "El calendario escolar es el feed público de Crosby ISD. Las fechas clave se identifican con patrones de título probados (sin clases, vacaciones, salida temprana, periodos de calificaciones); una fecha que el distrito no ha publicado no aparece."],
      ["News headlines are gathered from Google News and filtered for relevance to Crosby and nearby towns. This site does not write or edit the stories; each links to its publisher.", "Los titulares se reúnen de Google News y se filtran por relevancia para Crosby y pueblos cercanos. Este sitio no escribe ni edita las notas; cada una enlaza a su medio."],
    ],
  },
];

const t = (pair, lang) => (lang === "es" ? pair[1] : pair[0]);
const pageName = (p, lang) =>
  ({
    "/weather": ["Weather", "Clima"], "/hourly": ["Hourly", "Por hora"], "/alerts": ["Alerts", "Alertas"], "/water": ["Water levels", "Niveles de agua"],
    "/history": ["Warning history", "Historial de avisos"], "/rain": ["Rain totals", "Totales de lluvia"], "/air": ["Air quality", "Calidad del aire"], "/uv": ["UV index", "Índice UV"], "/pollen": ["Pollen", "Polen"],
    "/burn-ban": ["Burn ban", "Prohibición de quemas"], "/tropics": ["Tropics", "Trópicos"], "/traffic": ["Traffic", "Tráfico"],
    "/fishing": ["Fishing", "Pesca"], "/calendar": ["School calendar", "Calendario escolar"], "/news": ["News", "Noticias"],
  })[p][lang === "es" ? 1 : 0];

export function methodsHtml(lang) {
  const title = T(lang, "How the Numbers Are Made", "Cómo se obtienen las cifras");
  const desc = T(lang, "Where every number on crosbynews.com comes from, how it is computed, and what it cannot tell you.", "De dónde viene cada cifra de crosbynews.com, cómo se calcula y lo que no puede decirte.");
  const href = (p) => (lang === "es" ? esPath(p) : p);
  const sections = SECTIONS.map(
    (s) => `  <section class="card" id="${s.id}">
    <h2>${esc(t(s.h, lang))}</h2>
${s.p.map((p) => `    <p>${esc(t(p, lang))}</p>`).join("\n")}
${s.pages ? `    ${linkRow(lang, s.pages.map((p) => ({ path: p, label: pageName(p, lang) })), T(lang, `Pages about ${t(s.h, "en")}`, `Páginas sobre ${t(s.h, "es")}`))}` : ""}
  </section>`,
  ).join("\n");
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
  .card { background:var(--card); border-radius:12px; padding:0.9rem 1.1rem; margin-top:1rem; box-shadow:0 1px 3px rgba(0,0,0,0.07); }
  .card h2 { margin:0 0 0.5rem; }
  .card p { margin:0.45rem 0; }
  .lede { font-size:1.05rem; }
</style>
</head>
<body>
${topbar(PATH, lang)}
<main id="main">
  <h1>${esc(title)}</h1>
  <p class="lede">${esc(desc)} ${T(lang, `Questions or a correction: <a href="${href("/contact")}">contact</a>.`, `Preguntas o una corrección: <a href="${href("/contact")}">contacto</a>.`)}</p>
${sections}
</main>
${footer({ page: PATH, lang, source: T(lang, "Sources are named in each section and on each page.", "Las fuentes se nombran en cada sección y en cada página.") })}
</body>
</html>`;
}

export function methodsMarkdown(lang) {
  const out = [`# ${T(lang, "How the Numbers Are Made", "Cómo se obtienen las cifras")}`, "", T(lang, "Where every number on crosbynews.com comes from, how it is computed, and what it cannot tell you.", "De dónde viene cada cifra de crosbynews.com, cómo se calcula y lo que no puede decirte."), ""];
  for (const s of SECTIONS) {
    out.push(`## ${t(s.h, lang)}`, "", ...s.p.flatMap((p) => [t(p, lang), ""]));
    if (s.pages) out.push(`${T(lang, "See", "Ver")}: ${s.pages.map((p) => `[${pageName(p, lang)}](${SITE}${lang === "es" ? esPath(p) : p})`).join(" · ")}`, "");
  }
  out.push("---", `[crosbynews.com](${canonicalFor("/", lang)})`);
  return out.join("\n");
}
