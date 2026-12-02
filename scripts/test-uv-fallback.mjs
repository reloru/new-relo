// UV fallback to uvindexapi.com while EPA's hourly product is down.
//
// Why this file exists: EPA's hourly UV product has gone down for days at a
// time (404 for every Texas ZIP), and EPA's daily product can lag a day
// behind, which left the site with no UV for today. uvindexapi.com's hourly
// forecast fills in. Its rows must reach the pages in EPA's shape (whole
// numbers, the forecast day's daytime hours only), never mix with EPA's rows
// within a day, and every page and response that shows them must name
// uvindexapi.com with the link its CC BY-SA licence requires.
//
// UVAPI_DEC02 is trimmed from the real response served on 2026-12-02 at
// 03:40 UTC (values verbatim), plus rows chosen to be dropped.
//
// Run: node scripts/test-uv-fallback.mjs

import { parseUvIndexApi, fetchUv, carryUvToday, uvCurrent, uvPeakToday } from "../src/features/air.js";
import { createHarness } from "./lib/harness.mjs";

let failed = 0;
const check = (label, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `\n          expected ${JSON.stringify(expected)}\n          actual   ${JSON.stringify(actual)}`}`);
};

const UVAPI_DEC02 = {
  ok: true,
  timezone: { id: "America/Chicago", name: "Central Standard Time" },
  hourly: [
    { date: "2026-12-01", time: "12:00:00", uv_index: 4.1 },
    { date: "2026-12-02", time: "05:00:00", uv_index: 0 },
    { date: "2026-12-02", time: "06:00:00", uv_index: 0 },
    { date: "2026-12-02", time: "09:00:00", uv_index: 0.8 },
    { date: "2026-12-02", time: "12:00:00", uv_index: 3.6 },
    { date: "2026-12-02", time: "13:00:00", uv_index: 3.3 },
    { date: "2026-12-02", time: "15:00:00", uv_index: 1.5 },
    { date: "2026-12-02", time: "18:00:00", uv_index: 0 },
    { date: "2026-12-02", time: "19:00:00", uv_index: 0 },
    { date: "2026-12-02", time: "23:00:00", uv_index: 0 },
    { date: "2026-12-04", time: "12:00:00", uv_index: 3.9 },
    { date: "2026-12-05", time: "12:00:00", uv_index: 4.0 },
    { date: "2026-12-02", time: "14:00:00", uv_index: null },
  ],
  meta: { source: { attribution: "UV Index Data retrieved from https://uvindexapi.com.", url: "https://uvindexapi.com" } },
};

console.log("\nparseUvIndexApi — EPA's shape: whole numbers, today to two days ahead, 6 AM to 6 PM:");
check("rows for 2026-12-02", parseUvIndexApi(UVAPI_DEC02, "2026-12-02"), [
  { date: "2026-12-02", hour: 6, value: 0 },
  { date: "2026-12-02", hour: 9, value: 1 },
  { date: "2026-12-02", hour: 12, value: 4 },
  { date: "2026-12-02", hour: 13, value: 3 },
  { date: "2026-12-02", hour: 15, value: 2 },
  { date: "2026-12-02", hour: 18, value: 0 },
  { date: "2026-12-04", hour: 12, value: 4 },
]);
check("another time zone is refused", parseUvIndexApi({ ...UVAPI_DEC02, timezone: { id: "UTC" } }, "2026-12-02"), null);
check("ok:false is refused", parseUvIndexApi({ ...UVAPI_DEC02, ok: false }, "2026-12-02"), null);
check("no usable rows → null", parseUvIndexApi({ ...UVAPI_DEC02, hourly: [{ date: "2026-12-02", time: "03:00:00", uv_index: 0 }] }, "2026-12-02"), null);

console.log("\nfetchUv — EPA hourly, then uvindexapi.com, then EPA's daily peak:");
const realFetch = globalThis.fetch;
const realNow = Date.now;
Date.now = () => Date.parse("2026-12-02T10:00:00-06:00");
const EPA_DAILY = [{ ZIP_CODE: "77532", UV_INDEX: "4", DATE: "Dec/02/2026" }];
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const stub = (routes) => {
  const calls = [];
  globalThis.fetch = async (u) => {
    const url = String(u);
    calls.push(url);
    if (url.includes("UVHOURLY")) return routes.hourly();
    if (url.includes("uvindexapi.com")) return routes.alt();
    if (url.includes("UVDAILY")) return routes.daily();
    throw new Error(`unexpected ${url}`);
  };
  return calls;
};
const notFound = () => json({ error: "The UV results could not be found for that location." }, 404);
try {
  let calls = stub({ hourly: notFound, alt: () => json(UVAPI_DEC02), daily: () => json(EPA_DAILY) });
  const alt = await fetchUv();
  check("EPA hourly 404 → uvindexapi.com rows", { source: alt.source, degraded: alt.degraded, n: alt.hourly.length, noon: alt.hourly.find((e) => e.hour === 12)?.value }, { source: "uvindexapi", degraded: "EPA UV request failed: 404", n: 7, noon: 4 });
  check("asks for Central time explicitly", calls.some((u) => u.includes("uvindexapi.com") && u.includes("timezone=America/Chicago")), true);
  check("EPA's daily product is not fetched when uvindexapi.com answered", calls.some((u) => u.includes("UVDAILY")), false);

  stub({ hourly: notFound, alt: () => json({ ok: false, message: "down" }, 503), daily: () => json(EPA_DAILY) });
  const daily = await fetchUv();
  check("uvindexapi.com 503 → EPA's daily peak", { source: daily.source, daily: daily.daily, hourly: daily.hourly }, { source: undefined, daily: { date: "2026-12-02", peak: 4 }, hourly: [] });

  calls = stub({ hourly: () => json([{ DATE_TIME: "Dec/02/2026 12 PM", UV_VALUE: 4 }]), alt: () => json(UVAPI_DEC02), daily: () => json(EPA_DAILY) });
  const epa = await fetchUv();
  check("EPA hourly up → EPA rows, no source tag", { source: epa.source, hourly: epa.hourly }, { source: undefined, hourly: [{ date: "2026-12-02", hour: 12, value: 4 }] });
  check("uvindexapi.com is not called while EPA answers", calls.some((u) => u.includes("uvindexapi.com")), false);
} finally {
  globalThis.fetch = realFetch;
}

console.log("\ncarryUvToday — rows carry only between snapshots from the same forecast:");
const epaSnap = { hourly: [{ date: "2026-12-02", hour: 12, value: 5 }, { date: "2026-12-02", hour: 13, value: 5 }] };
const altSnap = { source: "uvindexapi", degraded: "x", hourly: [{ date: "2026-12-03", hour: 12, value: 4 }] };
check("EPA rows are not merged into a uvindexapi.com snapshot", carryUvToday(altSnap, epaSnap).hourly, altSnap.hourly);
check("uvindexapi.com rows are not merged into an EPA snapshot", carryUvToday(epaSnap, { ...altSnap, hourly: [{ date: "2026-12-02", hour: 14, value: 3 }] }).hourly, epaSnap.hourly);
check("same source still carries today's rows", carryUvToday(altSnap, { ...altSnap, hourly: [{ date: "2026-12-02", hour: 12, value: 4 }] }).hourly, [{ date: "2026-12-03", hour: 12, value: 4 }, { date: "2026-12-02", hour: 12, value: 4 }]);

console.log("\nNo night value is invented from uvindexapi.com's 24-hour rows:");
Date.now = () => Date.parse("2026-12-02T23:00:00-06:00");
const altData = { uv: { source: "uvindexapi", hourly: parseUvIndexApi(UVAPI_DEC02, "2026-12-02") } };
check("11 PM: current UV → null", uvCurrent(altData), null);
check("11 PM: peak today → 4", uvPeakToday(altData), 4);
Date.now = realNow;

console.log("\nEvery surface names uvindexapi.com while its numbers are shown:");
// The fixture's clock is 2026-11-10 22:20 CT; today's and tomorrow's rows.
const day = (date) => [6, 9, 12, 13, 15, 18].map((hour, i) => ({ date, hour, value: [0, 1, 4, 3, 2, 0][i] }));
const fallback = { source: "uvindexapi", degraded: "EPA UV request failed: 404", hourly: [...day("2026-11-10"), ...day("2026-11-11")] };
const h = await createHarness({ mutate: (v) => { v.weather.uv = fallback; } });
const LINK = '<a href="https://uvindexapi.com">uvindexapi.com</a>';
for (const path of ["/uv", "/es/uv", "/", "/es", "/weather", "/es/weather"]) {
  const html = await (await h.get(path, { headers: { accept: "text/html" } })).text();
  check(`${path}: links uvindexapi.com`, html.includes(LINK), true);
}
const uvHtml = await (await h.get("/uv", { headers: { accept: "text/html" } })).text();
check("/uv: footer no longer credits the EPA for the numbers", uvHtml.includes('UV forecast from the <a href="https://www.epa.gov/sunsafety">'), false);
check("/uv: says the EPA's hourly forecast is not available", uvHtml.includes("The EPA's hourly UV forecast is not available right now"), true);
const uvMd = await (await h.get("/uv", { headers: { accept: "text/markdown" } })).text();
check("/uv Markdown: links uvindexapi.com", uvMd.includes("[uvindexapi.com](https://uvindexapi.com)"), true);
const api = await (await h.get("/api/weather")).json();
check("/api/weather: uv carries attribution and licence", { peak: api.uv?.peakToday, attribution: api.uv?.attribution, license: api.uv?.license, named: /uvindexapi\.com/.test(api.uv?.source || "") }, { peak: 4, attribution: "UV Index Data retrieved from https://uvindexapi.com.", license: "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)", named: true });

const plain = await createHarness({ mutate: (v) => { v.weather.uv = { hourly: day("2026-11-10") }; } });
const epaHtml = await (await plain.get("/uv", { headers: { accept: "text/html" } })).text();
check("EPA data: /uv credits the EPA", epaHtml.includes('UV forecast from the <a href="https://www.epa.gov/sunsafety">'), true);
check("EPA data: no uvindexapi.com link", epaHtml.includes("uvindexapi.com"), false);
const epaApi = await (await plain.get("/api/weather")).json();
check("EPA data: /api/weather source is the EPA, no licence field", { source: epaApi.uv?.source, license: epaApi.uv?.license }, { source: "U.S. EPA (Envirofacts UV, ZIP 77532)", license: undefined });

console.log(failed ? `\n${failed} check(s) failed` : "\nall UV fallback checks passed");
process.exit(failed ? 1 : 0);
