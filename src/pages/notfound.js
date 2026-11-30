// The 404 a browser sees: the site's header, one sentence, and the way back,
// in the language of the address. A request that does not ask for HTML (an
// API client, a crawler fetching a feed) still gets the 9-byte plain-text
// "Not found" from the router.
import { T } from "../i18n.js";
import { BASE_CSS } from "../assets/base-css.js";
import { topbar, linkRow } from "../chrome.js";
import { sharedHead } from "../seo.js";
import { pageFor } from "../registry.js";

export function notFoundHtml(page, lang) {
  const name = (p) => T(lang, pageFor(p).name.en, pageFor(p).name.es);
  return `<!DOCTYPE html>
<html lang="${T(lang, "en", "es-MX")}">
<head>
<meta charset="utf-8">
<title>${T(lang, "Page not found", "Página no encontrada")} &mdash; crosbynews.com</title>
<meta name="robots" content="noindex">
${sharedHead(lang)}
<style>${BASE_CSS}
  .nf { margin:0.6rem 0 1rem; }
</style>
</head>
<body>
${topbar(page, lang)}
<main id="main">
  <h1>${T(lang, "Page not found", "Página no encontrada")}</h1>
  <p class="nf">${T(lang, "There is no page at this address. Every page on the site is listed on the sitemap.", "No hay ninguna página en esta dirección. Todas las páginas del sitio están en el mapa del sitio.")}</p>
  ${linkRow(lang, [{ path: "/", label: name("/") }, { path: "/sitemap", label: name("/sitemap") }], T(lang, "Ways back", "Para volver"))}
</main>
</body>
</html>`;
}
