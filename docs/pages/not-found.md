# The 404 page

What an unknown address answers. Not a registry page: it has no canonical, no
sitemap entry and no Markdown form.

| | |
|---|---|
| **Handler** | `notFoundHtml(page, lang)` (`src/pages/notfound.js`), called from the router's fall-through |
| **Status** | `404` always |
| **Spanish** | an address under `/es/` gets the Spanish page |

## Who gets which

- **A browser** (GET or HEAD with `text/html` in `Accept`, outside `/api/`):
  the site header (`topbar`), "Page not found" / "Página no encontrada", one
  sentence pointing at the sitemap, and two buttons: the home page and
  `/sitemap`. `<meta name="robots" content="noindex">`. The header's language
  link goes to the same address in the other language, which is its 404.
- **Anything else**, and every `/api/` path: the 9-byte plain-text
  `Not found` that API clients and scripts already parse.

Until 2026-11-30 a browser also got the plain text: no navigation, no
Spanish, no way back (audit LIVE-2).

Both forms send `Vary: Accept` and `Cache-Control: no-store`: which one a
request gets depends on `Accept`, and a 404 is heuristically cacheable
(RFC 9111 §4.2.2), so a cache in between must not hand one client's form to
another. Until 2026-12-01 neither header was sent (audit LIVE-5).

## Tested

`scripts/test-routes.mjs`: the English and Spanish pages, and the plain text
for `*/*`, JSON and an `/api/` path, each with `Vary: Accept` and `no-store`.
