// Shared page chrome: the header nav and the footer every page renders.
// One markup, two layouts — the desktop bar is a flat inline row, and the same
// links become a grouped hamburger menu at <=920px.

import { T, esPath } from "./i18n.js";
import { esc, fullTime, dateStamp } from "./lib/format.js";
import { PAGES, SECTIONS } from "./registry.js";

// Site header with cross-page nav. `current` is the active EN path key for
// aria-current; `lang` selects English vs Spanish labels and the /es hrefs, and
// adds a language toggle linking to the same page in the other language.
export function topbar(current, lang = "en") {
  const es = lang === "es";
  // `cls` marks a link mobile-menu-only (m-only): shown in the grouped
  // hamburger, hidden from the flat desktop bar so the desktop nav stays lean.
  const link = (enHref, label, cls) =>
    `<a href="${es ? esPath(enHref) : enHref}"${cls ? ` class="${cls}"` : ""}${current === enHref ? ' aria-current="page"' : ""}>${label}</a>`;
  const t = (en, esLabel) => (es ? esLabel : en);
  // Section labels are hidden on desktop (flat inline bar) and shown as
  // group headers only when the mobile menu is open. One markup, two layouts.
  const group = (label) => `<span class="nav-group-label">${label}</span>`;
  const toggle = es
    ? `<a class="lang" hreflang="en-US" lang="en" href="${current}">English</a>`
    : `<a class="lang" hreflang="es-MX" lang="es" href="${esPath(current)}">Español</a>`;
  // The links come from the registry, in its order. A group label is emitted
  // whenever the section's nav heading changes; Home sits above the first one.
  const navLabel = (p) => SECTIONS.find((sec) => sec.id === p.section).nav;
  const items = [];
  let heading = null;
  for (const p of PAGES) {
    if (!p.nav) continue;
    const h = navLabel(p);
    if (p.path !== "/" && h.en !== heading) {
      heading = h.en;
      items.push(group(t(h.en, h.es)));
    }
    items.push(link(p.path, t(p.nav.en, p.nav.es), p.nav.desktop ? undefined : "m-only"));
  }
  return `<header class="topbar">
  <a class="skip-link" href="#main">${t("Skip to content", "Saltar al contenido")}</a>
  <a class="brand" href="${es ? "/es" : "/"}">crosbynews.com</a>
  <nav>
    <details class="nav-menu">
      <summary aria-label="${t("Menu", "Menú")}"><span aria-hidden="true">&#9776;</span></summary>
      <div class="nav-links">${items.join(" ")}</div>
    </details>
    ${toggle}
  </nav>
</header>`;
}

// A row of links to other pages, drawn as separate buttons, each with its own
// label: never words joined by commas, which read as one phrase with lesser
// trailing items. `items` = { path (English), hash?, label } for a page on this
// site, or { url, label } for another site; falsy entries are skipped.
export function linkRow(lang, items, label) {
  const list = items.filter(Boolean);
  if (!list.length) return "";
  const href = (i) => i.url ?? `${lang === "es" ? esPath(i.path) : i.path}${i.hash ?? ""}`;
  return `<nav class="link-row" aria-label="${esc(label ?? T(lang, "Related pages", "Páginas relacionadas"))}">${list.map((i) => `<a class="link-btn" href="${esc(href(i))}">${esc(i.label)}</a>`).join("")}</nav>`;
}

// The tab row across the weather views, the Today / Hourly / 10 Day row that
// Weather.com and Weather Underground use, so a phone visitor moves between
// them without opening the menu. It is the first thing in <main> on each of
// these pages, and the page itself is marked aria-current. When the six do
// not fit (narrower than about 390 px), the row scrolls sideways; its links
// take focus, so a keyboard reaches the ones past the edge.
export const WEATHER_TABS = [
  { path: "/weather", en: "Weather", es: "Clima" },
  { path: "/hourly", en: "Hourly", es: "Por hora" },
  { path: "/radar", en: "Radar", es: "Radar" },
  { path: "/rain", en: "Rain", es: "Lluvia" },
  { path: "/uv", en: "UV", es: "UV" },
  { path: "/alerts", en: "Alerts", es: "Alertas" },
];

export function weatherTabs(current, lang) {
  const es = lang === "es";
  const tab = (t) => `<a class="tab" href="${es ? esPath(t.path) : t.path}"${t.path === current ? ' aria-current="page"' : ""}>${es ? t.es : t.en}</a>`;
  return `<nav class="tab-row" aria-label="${T(lang, "Weather pages", "Páginas del clima")}">${WEATHER_TABS.map(tab).join("")}</nav>`;
}

// The opening tag of a box that scrolls sideways (a wide table, the hourly
// strip). A keyboard user can only scroll a region that takes focus, so it is
// focusable and named (WCAG 2.1.1); the label says what is inside.
export const scrollBox = (label, cls = "tbl-wrap") => `<div class="${cls}" tabindex="0" role="region" aria-label="${esc(label)}">`;

export const WEATHER_PAGES = new Set(["/", "/weather", "/hourly", "/radar", "/alerts"]);

export function footer({ page, lang = "en", source, data }) {
  const es = lang === "es";
  const lk = (enHref, label) => `<a href="${es ? esPath(enHref) : enHref}">${label}</a>`;
  const mdHref = (es ? esPath(page) : page) + "?format=md";

  const weatherLine = WEATHER_PAGES.has(page) && data
    ? `${!(data.alerts ?? []).length ? T(lang, "No active weather alerts. ", "Sin alertas meteorológicas activas. ") : ""}${source}<br>
  ${T(lang, "Updated", "Actualizado")} ${dateStamp(data.updated, lang)}. ${T(lang, "Refreshed every 15 minutes.", "Se actualiza cada 15 minutos.")}`
    : source;

  const links = `<div class="footer-links">${PAGES.filter((p) => p.footer).map((p) => lk(p.path, T(lang, p.footer.en, p.footer.es))).join(" ")} <a href="${mdHref}">${T(lang, "This page as Markdown", "Esta página en Markdown")}</a></div>`;

  const disclaimer = `<div class="footer-disclaimer">${T(lang, "crosbynews.com is run independently. It is not part of the National Weather Service, NOAA or any government agency.", "crosbynews.com es un sitio independiente. No forma parte del Servicio Meteorológico Nacional, la NOAA ni ninguna agencia de gobierno.")}</div>`;

  return `<footer>
  ${weatherLine}
  ${links}
  ${disclaimer}
</footer>`;
}
