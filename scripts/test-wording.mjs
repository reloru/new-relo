// The wording, checked on the pages as they ship.
//
// Two habits creep back one page at a time and nothing else would catch them:
// an emoji or symbol standing in for a word, and an arrow tacked onto a link
// instead of words that say where it goes. Symbols are still used as
// decoration (the status panels, the menu button), but only inside a
// <span aria-hidden="true">, so the text reads the same without them.
//
// Every page in the registry is rendered in both languages by the real Worker
// against the KV fixtures, and the rules are applied to the bytes it returns.
//
// Run: node scripts/test-wording.mjs

import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { createHarness, SRC } from "./lib/harness.mjs";
import { PAGES } from "../src/registry.js";

const h = await createHarness();
const failures = [];
const fail = (msg) => failures.push(msg);

// Emoji and symbol blocks, plus the arrows and marks that were used as icons.
const PICTOGRAPH = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{24D8}\u{2190}-\u{21FF}\u{2139}]/u;
// Technical notation in the two developer pages is not decoration.
const ARROW_OK = new Set(["/developers", "/mcp"]);

// "We", "us" and "our" as words. Case matters: "US-90" and "U.S." are not "us",
// and neither is the end of a web address ("waterqualitydata.us").
const FIRST_PERSON_EN = /(?<![.\w])(?:[Ww]e|us|[Oo]urs?)\b/;
const FIRST_PERSON_ES = /\b(?:[Nn]osotros|[Nn]uestr[oa]s?)\b/;
// Pages whose text is mostly someone else's words.
const THIRD_PARTY_TEXT = new Set(["/", "/weather", "/hourly", "/alerts", "/news", "/calendar", "/traffic"]);

// Split HTML without regex replacement: drop everything between the open and
// close of an element by index, and walk tags one character at a time.
const dropElements = (html, name) => {
  let out = "", i = 0;
  for (;;) {
    const open = html.indexOf(`<${name}`, i);
    if (open < 0) return out + html.slice(i);
    out += html.slice(i, open);
    const close = html.indexOf(`</${name}>`, open);
    if (close < 0) return out;
    i = close + name.length + 3;
  }
};
const HIDDEN = '<span aria-hidden="true">';
const HIDDEN_ICON = '<span class="status-icon" aria-hidden="true">';
const dropHidden = (html) => {
  for (const open of [HIDDEN, HIDDEN_ICON]) {
    for (;;) {
      const at = html.indexOf(open);
      if (at < 0) break;
      const close = html.indexOf("</span>", at);
      if (close < 0) break;
      html = html.slice(0, at) + html.slice(close + 7);
    }
  }
  return html;
};
const textOf = (html) => {
  let out = "", inTag = false;
  for (const ch of html) {
    if (ch === "<") { inTag = true; out += " "; } else if (ch === ">") inTag = false; else if (!inTag) out += ch;
  }
  return out;
};

const decode = (s) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&rarr;/g, "→").replace(/&larr;/g, "←");

let pages = 0;
for (const p of PAGES) {
  for (const lang of ["en", "es"]) {
    const path = lang === "es" ? (p.path === "/" ? "/es" : `/es${p.path}`) : p.path;
    const res = await h.get(path, { headers: { accept: "text/html" } });
    if (res.status !== 200) { fail(`${path}: status ${res.status}`); continue; }
    const html = await res.text();
    pages++;

    // What a reader sees: the body, without scripts, styles or tags.
    const body = decode(dropElements(dropElements(html.slice(html.indexOf("<body")), "script"), "style"));
    // A symbol is allowed as decoration only: inside a <span aria-hidden="true">,
    // where a screen reader skips it and the words beside it carry the meaning.
    const text = textOf(dropHidden(body));
    if (!ARROW_OK.has(p.path)) {
      const hit = PICTOGRAPH.exec(text);
      if (hit) fail(`${path}: pictograph "${hit[0]}" in the text: "${text.slice(Math.max(0, hit.index - 40), hit.index + 20).replace(/\s+/g, " ")}"`);
    }
    for (const [, label] of body.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
      if (/[←-⇿]/.test(label)) fail(`${path}: an arrow in a link: "${textOf(label).trim()}"`);
      if (/^\s*\[[\s\S]*\]\s*$/.test(textOf(label))) fail(`${path}: brackets typed around a link: "${textOf(label).trim()}" (use linkRow() buttons)`);
    }
    // Links to other pages stand apart as buttons (linkRow() in chrome.js),
    // never strung together with commas or dots, which read as one phrase whose
    // later items rank below the first.
    const mainHtml = body.slice(body.indexOf("<main"), body.lastIndexOf("</main>"));
    const joined = /<\/a>\s*(,|·|&middot;|\|)\s*<a\b/.exec(mainHtml);
    if (joined) fail(`${path}: links joined by "${joined[1]}": "${textOf(mainHtml.slice(Math.max(0, joined.index - 120), joined.index + 80)).replace(/\s+/g, " ").trim()}"`);
    // The site is run by one person, so it says "this site", not "we". Text
    // the site did not write (headlines, NWS prose, school event titles) is
    // quoted as published and is not held to this.
    if (!THIRD_PARTY_TEXT.has(p.path)) {
      const hit = (lang === "es" ? FIRST_PERSON_ES : FIRST_PERSON_EN).exec(text);
      if (hit) fail(`${path}: first person "${hit[0]}" in the text: "${text.slice(Math.max(0, hit.index - 50), hit.index + 30).replace(/\s+/g, " ")}"`);
    }
    // One <h1>, and the menu button has a name a screen reader can say.
    if ((html.match(/<h1\b/g) || []).length !== 1) fail(`${path}: ${(html.match(/<h1\b/g) || []).length} <h1> elements`);
    if (!html.includes(lang === "es" ? '<summary aria-label="Menú">' : '<summary aria-label="Menu">')) fail(`${path}: the menu button has no label`);
  }
}
if (pages < 50) fail(`only ${pages} pages rendered; the registry or the harness changed`);

// The front page, by hand.
const home = await (await h.get("/")).text();
for (const [needle, why] of [
  ['<a class="brand" href="/">crosbynews.com</a>', "the masthead"],
  ['<div class="hub-hero">', "current conditions sit in the coloured panel"],
  ['<section class="hub-card"', "each section is a card"],
  ["<summary>What these numbers mean</summary>", "one explainer, not five"],
  [">Seven-day forecast</a>", "the button says where it goes"],
]) if (!home.includes(needle)) fail(`/: missing ${needle} (${why})`);
for (const gone of ["at a Glance", "Full forecast", "Details", "Fast, ad-free"]) if (home.includes(gone)) fail(`/: "${gone}" is back`);

// The tab row across the weather pages (weatherTabs() in chrome.js), written
// out by hand: six tabs in this order, the page itself marked current, the
// Spanish row linking only /es pages, and no row on a page outside the set.
const TABS_EN = '<nav class="tab-row" aria-label="Weather pages"><a class="tab" href="/weather">Weather</a><a class="tab" href="/hourly">Hourly</a><a class="tab" href="/radar">Radar</a><a class="tab" href="/rain">Rain</a><a class="tab" href="/uv">UV</a><a class="tab" href="/alerts">Alerts</a></nav>';
const TABS_ES = '<nav class="tab-row" aria-label="Páginas del clima"><a class="tab" href="/es/weather">Clima</a><a class="tab" href="/es/hourly">Por hora</a><a class="tab" href="/es/radar">Radar</a><a class="tab" href="/es/rain">Lluvia</a><a class="tab" href="/es/uv">UV</a><a class="tab" href="/es/alerts">Alertas</a></nav>';
for (const path of ["/weather", "/hourly", "/radar", "/rain", "/uv", "/alerts"]) {
  for (const [prefix, row] of [["", TABS_EN], ["/es", TABS_ES]]) {
    const html = await (await h.get(prefix + path, { headers: { accept: "text/html" } })).text();
    const want = row.replace(`href="${prefix}${path}">`, `href="${prefix}${path}" aria-current="page">`);
    if (!html.includes(`<main id="main">\n  ${want}`)) fail(`${prefix}${path}: the weather tab row is missing, out of order, or not first in <main> with this page marked current`);
  }
}
for (const path of ["/", "/water", "/air", "/history"]) {
  if ((await (await h.get(path, { headers: { accept: "text/html" } })).text()).includes('class="tab-row"')) fail(`${path}: has the weather tab row, which belongs only to the six weather pages`);
}

// An outage branch is not rendered by the fixtures, so its wording is checked
// in the source: "not available right now", never "temporarily unavailable".
for (const dir of ["features", "pages"]) {
  for (const f of (await readdir(join(SRC, dir))).filter((x) => x.endsWith(".js"))) {
    const src = await readFile(join(SRC, dir, f), "utf8");
    const hit = /temporarily unavailable|temporalmente/i.exec(src);
    if (hit) fail(`src/${dir}/${f}: "${hit[0]}" (say "not available right now")`);
  }
}

// The desktop nav's links are separate words only while the gap reaches them:
// Chromium's ::details-content box sits between <details> and the links.
// scripts/test-layout.mjs measures it in a browser (16 px, not 4).
if (!home.includes("@media (min-width:921px) {\n    .nav-menu::details-content { display:contents; content-visibility:visible; }\n  }")) {
  fail("/: the desktop rule giving ::details-content display:contents is gone, so the nav links run together");
}

if (failures.length) {
  console.error(`Wording checks failed (${failures.length}):\n  ${failures.slice(0, 40).join("\n  ")}`);
  process.exit(1);
}
console.log(`Wording OK: ${pages} pages, no symbols in the text, no arrows on links and no "we".`);
