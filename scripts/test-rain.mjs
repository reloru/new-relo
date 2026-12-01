// /rain: what the page says from a seeded set of 15-minute readings, with the
// expected values written out by hand, plus the fetcher's parsing and the cron
// step against a stubbed USGS.
//
// Run: node scripts/test-rain.mjs

import { createHarness, SITE } from "./lib/harness.mjs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SRC = new URL("../src/", import.meta.url).pathname;
const RAIN = await import(pathToFileURL(join(SRC, "features/rain.js")).href);
const R = await import(pathToFileURL(join(SRC, "record.js")).href);

const failures = [];
const ok = (cond, what) => { if (!cond) failures.push(what); };
const eq = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };
const has = (body, text, what) => ok(body.includes(text), `${what}: expected ${JSON.stringify(text)}`);

// --- readings a day should hold ---
eq(["2026-03-08", "2026-11-01", "2025-03-09", "2025-11-02", "2026-06-01"].map(RAIN.expectedReadings), [92, 100, 92, 100, 96], "15-minute readings per Central day, DST days included");

// --- Central midnight: 05:00 UTC on a daylight-time day, 06:00 UTC on a
// standard-time day, and on the changeover Sundays the offset before 2 AM ---
eq(["2026-07-04", "2026-11-06", "2026-03-08", "2026-11-01"].map((d) => new Date(RAIN.ctMidnight(d)).toISOString()),
  ["2026-07-04T05:00:00.000Z", "2026-11-06T06:00:00.000Z", "2026-03-08T06:00:00.000Z", "2026-11-01T05:00:00.000Z"], "Central midnight for summer, winter and both changeover days");

// --- the fetcher: null and negative amounts dropped, `next` links followed, empty window free ---
{
  const calls = [];
  globalThis.fetch = async (u) => {
    calls.push(String(u));
    const page2 = String(u).includes("page=2");
    return new Response(JSON.stringify({
      features: page2
        ? [{ properties: { time: "2026-05-01T00:30:00+00:00", value: "0.10", approval_status: "Provisional" } }]
        : [
            { properties: { time: "2026-05-01T00:00:00+00:00", value: "0.25", approval_status: "Provisional" } },
            { properties: { time: "2026-05-01T00:15:00+00:00", value: null } },
            { properties: { time: "2026-05-01T00:20:00+00:00", value: "-1" } },
            { properties: { time: "2026-05-01T00:25:00+00:00", value: "1310.7" } },
          ],
      links: page2 ? [] : [{ rel: "next", href: "https://api.waterdata.usgs.gov/next?page=2" }],
    }), { headers: { "content-type": "application/json" } });
  };
  const got = await RAIN.fetchRainReadings({}, "2026-05-01T00:00:00Z", "2026-05-02T00:00:00Z");
  eq(got, [{ at: "2026-05-01T00:00:00.000Z", inches: 0.25, approval: "Provisional" }, { at: "2026-05-01T00:30:00.000Z", inches: 0.1, approval: "Provisional" }], "parsed readings across two pages; null, negative and impossible (1310.7 in) amounts left out");
  ok(calls[0].includes("time_series_id=" + RAIN.RAIN_SERIES) && calls[0].includes("parameter_code=00045"), "asks for the primary rain series only");
  calls.length = 0;
  eq(await RAIN.fetchRainReadings({}, "2026-05-02T00:00:00Z", "2026-05-02T00:00:00Z"), [], "an empty window returns nothing");
  eq(calls.length, 0, "...without a request");
}

// --- the page from seeded readings ---
const h = await createHarness();
const at = (iso) => new Date(iso).toISOString();
const seed = [];
// Thursday Nov 5, 2026 (Central): 96 readings, 0.40 + 7 x 0.10 = 1.10 in, heaviest 15 min 0.40.
for (let i = 0; i < 96; i++) seed.push({ at: at(Date.parse("2026-11-05T06:15:00Z") + i * 900e3), inches: i === 10 ? 0.4 : i < 18 && i > 10 ? 0.1 : 0 });
// Friday Nov 6: only 50 readings, 0.30 in -> incomplete.
for (let i = 0; i < 50; i++) seed.push({ at: at(Date.parse("2026-11-06T06:15:00Z") + i * 900e3), inches: i < 3 ? 0.1 : 0 });
// Sunday Nov 1 (fall back, 100 readings expected): 100 readings, one 0.004 in
// trace: under 0.01 in, so not a rain day.
for (let i = 0; i < 100; i++) seed.push({ at: at(Date.parse("2026-11-01T05:15:00Z") + i * 900e3), inches: i === 20 ? 0.004 : 0 });
// October 31: one reading of 0.05.
seed.push({ at: "2026-10-31T15:00:00.000Z", inches: 0.05 });
await R.recordRain(h.env, RAIN.RAIN_STATION, seed.map((r) => ({ ...r, approval: "Provisional" })));
eq(await h.env.DB.prepare("SELECT at, day FROM rain_readings WHERE at IN ('2026-11-05T06:15:00.000Z', '2026-11-06T06:00:00.000Z', '2026-11-06T06:15:00.000Z') ORDER BY at").all().then((r) => r.results.map((x) => x.day)), ["2026-11-05", "2026-11-05", "2026-11-06"], "00:15 CST opens a day, the reading stamped midnight closes the day before, 00:15 opens the next");

{
  const r = await h.get("/rain", { headers: { accept: "text/html" } });
  const body = await r.text();
  const main = body.slice(body.indexOf('<main id="main"'), body.lastIndexOf("</main>"));
  ok(r.status === 200, `status ${r.status}`);
  has(main, "The record starts on Sat, Oct 31, 2026.", "the record's first day");
  // Latest reading: Nov 6, 2026 18:30 UTC = 12:30 PM CST, the 50th reading of
  // Nov 6, which is every reading due since midnight: the day is in progress,
  // not incomplete.
  has(main, 'Last hour: 0.00 in. Through the reading of <time datetime="2026-11-06T18:30:00.000Z">Nov 6, 2026, 12:30 PM CT</time>.', "the last hour and the latest reading's time");
  has(main, "<dt>Last 24 hours</dt><dd>0.30 in</dd>", "the last 24 hours end at the latest reading (Nov 5's rain fell before the window), all 96 readings present");
  // Oct 31 to Nov 6: 0.05 + 0.004 + 1.10 + 0.30 = 1.454; Nov 2-4 have no readings.
  has(main, '<dt>Last 7 days</dt><dd>1.45 in <span class="inc">(incomplete)</span></dd>', "the last 7 calendar days, incomplete for the missing days");
  // Nov 1-6: 1.404 in over 246 readings of the 534 due (100 + 3 x 96 + 96 + 50).
  has(main, '<dt>November so far</dt><dd>1.40 in <span class="inc">(incomplete)</span></dd>', "the month so far");
  has(main, '<dt>2026 so far</dt><dd>1.45 in <span class="inc">(incomplete)</span></dd>', "the year so far, incomplete because the record starts Oct 31");
  has(main, '<li><span class="d"><time datetime="2026-11-06">Fri, Nov 6</time></span><span class="bar"><span style="width:27%"></span></span><span class="v">0.30 in</span><span class="inc">(so far)</span></li>', "today in the 7-day list, scaled against Nov 5's 1.10 in");
  has(main, '<li><span class="d"><time datetime="2026-11-04">Wed, Nov 4</time></span><span class="bar"><span style="width:0%"></span></span><span class="v">—</span><span class="inc">(no readings)</span></li>', "a day with no readings is not shown as dry");
  has(main, "<tr><td>2026 (from Oct 31, so far)</td><td class=\"num\">1.45 in</td><td class=\"num\">3</td><td class=\"num\">4 / 310 <span class=\"inc\">(1 incomplete)</span></td></tr>", "the year row: Jan 1 to Nov 6 is 310 days, and the record covers it from Oct 31");
  has(main, "<tr><td>November 2026</td><td class=\"num\">1.40 in</td><td class=\"num\">2</td><td class=\"num\">1.10 in</td><td class=\"num\">3 / 30</td></tr>", "the month row: the day in progress is not counted incomplete");
  has(main, "<tr><td>October 2026 (from Oct 31)</td><td class=\"num\">0.05 in</td><td class=\"num\">1</td><td class=\"num\">0.05 in</td><td class=\"num\">1 / 31 <span class=\"inc\">(1 incomplete)</span></td></tr>", "a partial first month says so");
  has(main, "<tr><td>1</td><td><time datetime=\"2026-11-05\">Thu, Nov 5, 2026</time></td><td class=\"num\">1.10 in</td><td class=\"num\">0.40 in</td></tr>", "the wettest day, with its heaviest 15 minutes");
  has(main, "<time datetime=\"2026-10-31\">Sat, Oct 31, 2026</time> <span class=\"inc\">(incomplete)</span>", "a day missing readings is marked");
  has(main, "<time datetime=\"2026-11-06\">Fri, Nov 6, 2026</time> <span class=\"inc\">(so far)</span>", "the day in progress is marked so far");
  has(main, "<time datetime=\"2026-11-01\">Sun, Nov 1, 2026</time></td>", "the fall-back Sunday's 100 readings make it complete");
  ok(main.indexOf('<section class="now" data-nosnippet>') > 0, "the live block is not quotable");
  ok(r.headers.get("last-modified") === null, "no Last-Modified header (2026-12-01 audit, LIVE-4)");
  const sitemapDate = (await (await h.get("/sitemap.xml")).text()).match(/<loc>[^<]*\/rain<\/loc>\s*<lastmod>([^<]+)/)?.[1];
  ok(sitemapDate === "2026-11-06T18:30:00.000Z", `the sitemap dates /rain by the latest reading (got ${sitemapDate})`);
}
{
  const es = await (await h.get("/es/rain", { headers: { accept: "text/html" } })).text();
  has(es, "Noviembre de 2026", "Spanish month");
  has(es, "(incompleto)", "Spanish incomplete mark");
  has(es, "<tr><td>2026 (desde el 31 de octubre, hasta ahora)</td>", "Spanish partial current year");
  has(es, "<tr><td>Octubre de 2026 (desde el 31 de octubre)</td>", "Spanish partial first month");
  const md = await (await h.get("/rain?format=md")).text();
  has(md, "| November 2026 | 1.40 in | 2 | 1.10 in | 3 / 30 |", "Markdown month row");
  has(md, "| October 2026 (from Oct 31) | 0.05 in | 1 | 0.05 in | 1 / 31 (1 incomplete) |", "Markdown partial first month");
  has(md, "| 2026 (from Oct 31, so far) | 1.45 in | 3 | 4 / 310 (1 incomplete) |", "Markdown partial current year");
  has(md, "- Last 7 days: 1.45 in (incomplete)\n", "Markdown 7-day total");
  has(md, "- Wed, Nov 4: — (no readings)\n", "Markdown day with no readings");
  const xml = await (await h.get("/sitemap.xml")).text();
  has(xml, `<loc>${SITE}/rain</loc>\n    <lastmod>2026-11-06T18:30:00.000Z</lastmod>`, "sitemap date is the latest reading");
  has(await (await h.get("/weather", { headers: { accept: "text/html" } })).text(), 'href="/rain"', "/weather links /rain");
  has(await (await h.get("/es/water", { headers: { accept: "text/html" } })).text(), 'href="/es/rain"', "/es/water links /es/rain");
  const methods = await (await h.get("/methods", { headers: { accept: "text/html" } })).text();
  has(methods, '<section class="card" id="rain">', "/methods has the anchor /rain links to");
  has(methods, "A 15-minute amount over 8 inches is treated as a sensor error", "/methods states the sensor-error limit from RAIN_MAX_15MIN");
  has(await (await h.get("/rain", { headers: { accept: "text/html" } })).text(), 'href="/methods#rain"', "/rain links /methods#rain");
}
{
  // One of today's readings goes missing: the day in progress is now incomplete.
  const gap = await createHarness();
  await R.recordRain(gap.env, RAIN.RAIN_STATION, seed.filter((r) => r.at !== "2026-11-06T10:00:00.000Z").map((r) => ({ ...r, approval: "Provisional" })));
  const g = await (await gap.get("/rain", { headers: { accept: "text/html" } })).text();
  has(g, "<time datetime=\"2026-11-06\">Fri, Nov 6, 2026</time> <span class=\"inc\">(incomplete)</span>", "a day in progress missing a reading is incomplete");
  has(g, '<dt>Last 24 hours</dt><dd>0.30 in <span class="inc">(incomplete)</span></dd>', "the 24 hours missing a reading are incomplete");
}
{
  const real = h.env.DB;
  h.env.DB = { prepare: () => { throw new Error("D1 down"); } };
  const quiet = console.error;
  console.error = () => {};
  const r = await h.get("/rain", { headers: { accept: "text/html" } });
  console.error = quiet;
  ok(r.status === 502, `a database failure answers 502, got ${r.status}`);
  h.env.DB = real;
}

// --- the get_rainfall tool, over the same seeded readings (values worked out by hand) ---
{
  const { runRainTool } = await import(pathToFileURL(join(SRC, "mcp/rain-tools.js")).href);
  const { mcpCallTool } = await import(pathToFileURL(join(SRC, "mcp/server.js")).href);
  const t = await runRainTool(h.env);
  const s = t.structuredContent;
  // Latest reading: Nov 6 18:30 UTC. Last hour = the four readings 17:30-18:30 UTC, all dry.
  eq(s.latestReading, "2026-11-06T18:30:00.000Z", "latest reading is the newest one");
  eq(s.windows.lastHour, { inches: 0, readings: 4, expectedReadings: 4, complete: true, provisionalReadings: 4 }, "last hour: four dry readings, complete");
  // Last 24 h: Nov 5 after 18:30 UTC is dry (46 readings), Nov 6 to 18:30 holds 0.30 in over 50 readings.
  eq(s.windows.last24Hours, { inches: 0.3, readings: 96, expectedReadings: 96, complete: true, provisionalReadings: 96 }, "last 24 hours: 0.30 in across 96 readings");
  eq(s.windows.todaySoFar, { day: "2026-11-06", inches: 0.3, readings: 50, expectedReadings: 96, complete: false, provisionalReadings: 50 }, "day so far is dated and partial");
  eq(s.recentDays, [
    { day: "2026-11-06", inches: 0.3, readings: 50, expectedReadings: 96, complete: false },
    { day: "2026-11-05", inches: 1.1, readings: 96, expectedReadings: 96, complete: true },
    { day: "2026-11-01", inches: 0, readings: 100, expectedReadings: 100, complete: true },
    { day: "2026-10-31", inches: 0.05, readings: 1, expectedReadings: 96, complete: false },
  ], "recent days, newest first; the 0.004 in trace rounds to 0 and is still a complete day");
  eq(s.since, "2026-10-31", "first recorded day");
  ok(t.content[0].text.includes("through the reading of Nov 6, 2026, 12:30 PM CT"), "text dates the latest reading in Central time");
  ok(t.content[0].text.includes("Last 24 hours: 0.30 in (96 of 96 readings)"), "text gives the 24-hour total with its reading count");
  ok(t.content[0].text.includes("2026-11-06 so far: 0.30 in (50 of 96 readings for the day)."), "text names the day so far with its reading count");
  ok(!t.content[0].text.includes("0.30000000000000004"), "no float residue in text");
  ok(s.notes.length === 4 && s.notes.some((n) => n.includes("provisional") || n.includes("Provisional")), "notes say the data is provisional");
  ok(s.station.id === "08072000" && s.page === SITE + "/rain", "station id and page link");

  // Through the tool's MCP path: a D1 failure answers isError and names the feed.
  const real = h.env.DB;
  h.env.DB = { prepare: () => { throw new Error("D1 down"); } };
  const quiet = console.error;
  console.error = () => {};
  const bad = await mcpCallTool("get_rainfall", {}, h.env);
  console.error = quiet;
  h.env.DB = real;
  ok(bad.isError === true, "a database failure is an isError result");
  ok(/rain record/.test(bad.content[0].text), `the error names the rain record: ${bad.content[0].text}`);

  // No readings yet: no windows, no days, and the text says so.
  const empty = await createHarness();
  const e = await runRainTool(empty.env);
  eq(e.structuredContent.windows, null, "no windows before any reading");
  eq(e.structuredContent.recentDays, [], "no days before any reading");
  eq(e.structuredContent.latestReading, null, "no latest reading before any reading");
  ok(e.content[0].text.startsWith("No rain readings have been recorded yet"), "empty record says so");
}

// --- a first year the record covers only partly, and is over ---
{
  const y = await createHarness();
  await R.recordRain(y.env, RAIN.RAIN_STATION, [
    { at: "2024-10-30T18:00:00.000Z", inches: 0.2, approval: "Approved" },
    { at: "2026-11-06T18:30:00.000Z", inches: 0, approval: "Provisional" },
  ]);
  const main = await (await y.get("/rain", { headers: { accept: "text/html" } })).text();
  has(main, "<tr><td>2024 (from Oct 30)</td>", "a past year the record starts in is labelled by its span");
  has(main, "<tr><td>2026 so far</td>", "a fully covered current year is just 'so far'");
  has(main, "<tr><td>October 2024 (from Oct 30)</td>", "the first month says where it starts");
  has(await (await y.get("/es/rain", { headers: { accept: "text/html" } })).text(), "<tr><td>2024 (desde el 30 de octubre)</td>", "Spanish past partial year");
  has(await (await y.get("/rain?format=md")).text(), "| 2024 (from Oct 30) | 0.20 in | 1 | 1 / 366 (1 incomplete) |", "Markdown past partial year");
}

// --- the window queries read a range of the primary key, never the table ---
// D1 read all ~73,000 rows for `day = ?` on every /rain request; `at > ? AND
// at <= ?` is served by PRIMARY KEY (station, at). Every SUM window query's
// plan must be bounded on `at`.
{
  const p = await createHarness();
  await R.recordRain(p.env, RAIN.RAIN_STATION, seed.map((r) => ({ ...r, approval: "Provisional" })));
  const seen = [];
  const prep = p.env.DB.prepare;
  p.env.DB.prepare = (sql) => {
    const st = prep(sql);
    const bind = st.bind;
    return { ...st, bind: (...a) => { seen.push({ sql, args: a }); return bind(...a); } };
  };
  await RAIN.loadRain(p.env);
  const windows = seen.filter((q) => q.sql.includes("SUM(inches) AS s"));
  eq(windows.length, 3, "three window queries: last hour, last 24 hours, today");
  for (const q of windows) {
    const plan = p.env.DB.raw.prepare(`EXPLAIN QUERY PLAN ${q.sql}`).all(...q.args).map((r) => r.detail).join("; ");
    ok(/PRIMARY KEY \(station=\? AND at>\? AND at<\?\)/.test(plan), `window query is bounded on at: ${plan}`);
  }
}

if (failures.length) {
  console.error(`\nRain checks failed (${failures.length}):\n  ${failures.join("\n  ")}\n`);
  process.exit(1);
}
console.log("Rain OK — USGS 15-minute amounts parsed and filed by Central day, totals summed at request time, incomplete days marked, both languages.");
process.exit(0);
