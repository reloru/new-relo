#!/usr/bin/env node
// Layout in a real browser: every page in both languages, rendered by the
// Worker against the test fixtures and loaded into Chromium.
//
// - At 1280 px the desktop nav links sit 16 px apart (the nav's 1rem gap).
//   Until 2026-11-30 Chromium's ::details-content box swallowed the gap and the
//   links were 4 px apart, a word space, so the bar read as one run of words.
// - At 320 px (WCAG 1.4.10 Reflow's width) no page scrolls sideways.
//
//   node scripts/test-layout.mjs
//
// Needs Playwright and Chromium: the global install in a Claude Code session,
// or PW_CHROMIUM pointing at a browser. Network is off; images do not load.

import { createRequire } from "node:module";
import { createHarness } from "./lib/harness.mjs";
import { PAGES } from "../src/registry.js";
import { esPath } from "../src/i18n.js";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  ({ chromium } = require("/opt/node22/lib/node_modules/playwright"));
}

const h = await createHarness();
const failures = [];
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage();
await page.route("**/*", (r) => (r.request().url().startsWith("https://crosbynews.com/") && r.request().resourceType() === "document" ? r.continue() : r.abort()));

let pages = 0;
for (const p of PAGES) {
  for (const lang of ["en", "es"]) {
    const path = lang === "es" ? esPath(p.path) : p.path;
    const html = await (await h.get(path, { headers: { accept: "text/html" } })).text();
    pages++;

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    const gaps = await page.evaluate(() => {
      const links = [...document.querySelectorAll(".topbar nav .nav-links a")].filter((a) => a.getBoundingClientRect().width);
      return links.slice(1).map((a, i) => Math.round(a.getBoundingClientRect().left - links[i].getBoundingClientRect().right));
    });
    if (!gaps.length) failures.push(`${path}: no desktop nav links visible at 1280 px`);
    const off = gaps.filter((g) => g !== 16);
    if (off.length) failures.push(`${path}: desktop nav gaps at 1280 px are ${gaps.join(", ")}, want 16`);

    await page.setViewportSize({ width: 320, height: 800 });
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    const over = await page.evaluate(() => {
      const w = document.documentElement.scrollWidth;
      if (w <= 320) return null;
      const wide = [...document.querySelectorAll("main *")]
        .filter((e) => e.getBoundingClientRect().right > 321 && !e.closest(".tbl-wrap, .hourly, pre"))
        .slice(0, 3)
        .map((e) => `${e.tagName.toLowerCase()}${e.className ? "." + String(e.className).split(" ")[0] : ""}`);
      return { w, wide };
    });
    if (over) failures.push(`${path}: scrolls sideways at 320 px (scrollWidth ${over.w}; ${over.wide.join(", ")})`);
  }
}
await browser.close();

if (failures.length) {
  console.error(`Layout checks failed (${failures.length}):\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log(`Layout OK: ${pages} pages, desktop nav links 16 px apart at 1280 px, no sideways scroll at 320 px.`);
