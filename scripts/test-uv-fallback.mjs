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
// OpenUV.io is the last hourly fallback, on a 50-a-day key, and its terms
// forbid passing the data on: the throttle must hold, and its numbers must
// never reach /api/weather or MCP. OPENUV_DEC02 is the real forecast the
// Worker received on 2026-12-02 (values and stamps verbatim).
//
// Run: node scripts/test-uv-fallback.mjs

import { parseUvIndexApi, fetchUv, carryUvToday, uvCurrent, uvPeakToday, parseOpenUv, openUvRows, OPENUV_KV_KEY, openUvCloudFactor, skyCoverByHour, applyCloudCover } from "../src/features/air.js";
import { fetchWeather } from "../src/features/weather.js";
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
// Stubs route on the parsed hostname, not a substring of the URL.
const host = (u) => new URL(u).hostname;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const stub = (routes) => {
  const calls = [];
  globalThis.fetch = async (u) => {
    const url = String(u);
    calls.push(url);
    if (url.includes("UVHOURLY")) return routes.hourly();
    if (host(url) === "uvindexapi.com") return routes.alt();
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
  check("asks for Central time explicitly", calls.some((u) => host(u) === "uvindexapi.com" && new URL(u).searchParams.get("timezone") === "America/Chicago"), true);
  check("EPA's daily product is not fetched when uvindexapi.com answered", calls.some((u) => u.includes("UVDAILY")), false);

  stub({ hourly: notFound, alt: () => json({ ok: false, message: "down" }, 503), daily: () => json(EPA_DAILY) });
  const daily = await fetchUv();
  check("uvindexapi.com 503 → EPA's daily peak", { source: daily.source, daily: daily.daily, hourly: daily.hourly }, { source: undefined, daily: { date: "2026-12-02", peak: 4 }, hourly: [] });

  calls = stub({ hourly: () => json([{ DATE_TIME: "Dec/02/2026 12 PM", UV_VALUE: 4 }]), alt: () => json(UVAPI_DEC02), daily: () => json(EPA_DAILY) });
  const epa = await fetchUv();
  check("EPA hourly up → EPA rows, no source tag", { source: epa.source, hourly: epa.hourly }, { source: undefined, hourly: [{ date: "2026-12-02", hour: 12, value: 4 }] });
  check("uvindexapi.com is not called while EPA answers", calls.some((u) => host(u) === "uvindexapi.com"), false);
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
check("EPA data: no uvindexapi.com link", /uvindexapi\.com/.test(epaHtml), false);
const epaApi = await (await plain.get("/api/weather")).json();
check("EPA data: /api/weather source is the EPA, no licence field", { source: epaApi.uv?.source, license: epaApi.uv?.license }, { source: "U.S. EPA (Envirofacts UV, ZIP 77532)", license: undefined });


console.log("\nparseOpenUv — stamps rounded to the hour, Central clock, 6 AM to 6 PM, whole numbers:");
const OPENUV_DEC02 = { result: [
  ["2026-12-02T13:00:34.741Z", 0], ["2026-12-02T14:00:34.741Z", 0.2365], ["2026-12-02T15:00:34.741Z", 0.977],
  ["2026-12-02T16:00:34.741Z", 1.9642], ["2026-12-02T17:00:34.741Z", 2.9514], ["2026-12-02T18:00:34.741Z", 3.517],
  ["2026-12-02T19:00:34.741Z", 3.1366], ["2026-12-02T20:00:34.741Z", 2.2727], ["2026-12-02T21:00:34.741Z", 1.1929],
  ["2026-12-02T22:00:34.741Z", 0.4319], ["2026-12-02T23:00:34.741Z", 0.0514],
  ["2026-12-03T01:00:00.000Z", 0], ["2026-12-01T17:59:47.531Z", 3.517], ["2026-12-02T18:30:00.000Z", null],
].map(([uv_time, uv]) => ({ uv_time, uv })) };
check("rows for 2026-12-02 (rounded value, raw kept)", parseOpenUv(OPENUV_DEC02, "2026-12-02"), [
  { date: "2026-12-02", hour: 7, value: 0, raw: 0 }, { date: "2026-12-02", hour: 8, value: 0, raw: 0.2365 }, { date: "2026-12-02", hour: 9, value: 1, raw: 0.977 },
  { date: "2026-12-02", hour: 10, value: 2, raw: 1.9642 }, { date: "2026-12-02", hour: 11, value: 3, raw: 2.9514 }, { date: "2026-12-02", hour: 12, value: 4, raw: 3.517 },
  { date: "2026-12-02", hour: 13, value: 3, raw: 3.1366 }, { date: "2026-12-02", hour: 14, value: 2, raw: 2.2727 }, { date: "2026-12-02", hour: 15, value: 1, raw: 1.1929 },
  { date: "2026-12-02", hour: 16, value: 0, raw: 0.4319 }, { date: "2026-12-02", hour: 17, value: 0, raw: 0.0514 },
]);
check("a :59:47 stamp rounds up to the hour (Dec 1, 12 PM)", parseOpenUv(OPENUV_DEC02, "2026-12-01"), [{ date: "2026-12-01", hour: 12, value: 4, raw: 3.517 }]);

console.log("\nCloud correction — OpenUV's FAQ factors on NWS sky cover:");
check("factor at 0, 19, 20, 69, 70, 89, 90, 100%", [0, 19, 20, 69, 70, 89, 90, 100].map(openUvCloudFactor), [1, 1, 0.89, 0.89, 0.73, 0.73, 0.31, 0.31]);
// Real NWS gridpoint skyCover values for HGX/75,101 (updated 2026-12-02 04:56 UTC), plus a P1DT2H span.
const GRID = { properties: { skyCover: { values: [
  { validTime: "2026-12-02T06:00:00+00:00/PT2H", value: 58 },
  { validTime: "2026-12-02T17:00:00+00:00/PT1H", value: 64 },
  { validTime: "2026-12-02T18:00:00+00:00/PT1H", value: 69 },
  { validTime: "2026-12-02T19:00:00+00:00/PT1H", value: 68 },
  { validTime: "2026-12-05T06:00:00+00:00/P1DT2H", value: 95 },
  { validTime: "bad", value: 50 },
] } } };
const sky = skyCoverByHour(GRID);
check("06Z/PT2H → midnight and 1 AM Central", [sky.get("2026-12-02 0"), sky.get("2026-12-02 1"), sky.get("2026-12-02 2")], [58, 58, undefined]);
check("17Z, 18Z, 19Z → 11 AM, noon, 1 PM Central", [sky.get("2026-12-02 11"), sky.get("2026-12-02 12"), sky.get("2026-12-02 13")], [64, 69, 68]);
check("P1DT2H spans 26 hours", [sky.get("2026-12-05 0"), sky.get("2026-12-06 1"), sky.get("2026-12-06 2")], [95, 95, undefined]);
const rows11to13 = parseOpenUv(OPENUV_DEC02, "2026-12-02").filter((e) => e.hour >= 11 && e.hour <= 13);
const adj = applyCloudCover({ source: "openuv", hourly: rows11to13 }, sky);
check("64–69% cover → ×0.89: 2.9514, 3.517, 3.1366 → 3, 3, 3", { values: adj.hourly.map((e) => e.value), sky: adj.hourly.map((e) => e.sky), adjusted: adj.cloudAdjusted }, { values: [3, 3, 3], sky: [64, 69, 68], adjusted: true });
const noon = (pct) => applyCloudCover({ hourly: [{ date: "2026-12-02", hour: 12, value: 4, raw: 3.517 }] }, new Map([["2026-12-02 12", pct]])).hourly[0].value;
check("noon 3.517 at 10%, 75%, 95% cover → 4, 3, 1", [noon(10), noon(75), noon(95)], [4, 3, 1]);
const partial = applyCloudCover({ hourly: [...rows11to13, { date: "2026-12-02", hour: 14, value: 2, raw: 2.2727 }] }, sky);
check("an hour without sky cover keeps its clear-sky value, and the snapshot is not adjusted", { v: partial.hourly[3].value, adjusted: partial.cloudAdjusted }, { v: 2, adjusted: false });
check("no sky cover at all → clear-sky values, not adjusted", (({ hourly, cloudAdjusted }) => ({ v: hourly.map((e) => e.value), cloudAdjusted }))(applyCloudCover({ hourly: rows11to13 }, null)), { v: [3, 4, 3], cloudAdjusted: false });

console.log("\nopenUvRows — the quota: cron only, one attempt per two hours, failures recorded, stop when low:");
const memKv = (init = {}) => {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return { m, get: async (k, t) => (m.has(k) ? (t === "json" ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); } };
};
const openUvStub = ({ status = 200, left = 40, body = OPENUV_DEC02 } = {}) => {
  const calls = [];
  globalThis.fetch = async (u, init) => {
    calls.push({ url: String(u), token: init?.headers?.["x-access-token"] });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "x-ratelimit-remaining": String(left) } });
  };
  return calls;
};
const T0 = Date.parse("2026-12-02T10:00:00-06:00");
const tick = (ms) => { Date.now = () => ms; };
try {
  tick(T0);
  let env = { OPENUV_API_KEY: "test-key", WEATHER: memKv() };
  let calls = openUvStub();
  const rows = await openUvRows(env, { allowFetch: true });
  check("first cron tick: exactly two calls", calls.length, 2);
  check("...one per day, each with dt", calls.map((c) => c.url.match(/dt=([^&]+)/)?.[1]), ["2026-12-02T18:00:00.000Z", "2026-12-03T18:00:00.000Z"]);
  check("...with the key in x-access-token", calls.every((c) => c.token === "test-key"), true);
  check("...returns today's rows (noon 4)", rows.find((e) => e.date === "2026-12-02" && e.hour === 12)?.value, 4);
  check("...and records the attempt", JSON.parse(env.WEATHER.m.get(OPENUV_KV_KEY)).lastAttemptAt, new Date(T0).toISOString());

  calls = openUvStub();
  tick(T0 + 15 * 60000);
  const again = await openUvRows(env, { allowFetch: true });
  check("15 minutes later: no call, cached rows", { calls: calls.length, n: again?.length }, { calls: 0, n: 11 });
  tick(T0 + 2 * 3600000);
  await openUvRows(env, { allowFetch: true });
  check("two hours later: two calls again", calls.length, 2);

  calls = openUvStub();
  tick(T0);
  check("cold warm (no allowFetch), empty cache: no call, null", { r: await openUvRows({ OPENUV_API_KEY: "k", WEATHER: memKv() }), calls: calls.length }, { r: null, calls: 0 });
  check("no key: no call, null", { r: await openUvRows({ WEATHER: memKv() }, { allowFetch: true }), calls: calls.length }, { r: null, calls: 0 });

  env = { OPENUV_API_KEY: "k", WEATHER: memKv() };
  calls = openUvStub({ status: 500 });
  check("failed attempt → null", await openUvRows(env, { allowFetch: true }), null);
  tick(T0 + 15 * 60000);
  await openUvRows(env, { allowFetch: true });
  check("...and the next tick does not retry", calls.length, 2);

  tick(T0);
  env = { OPENUV_API_KEY: "k", WEATHER: memKv() };
  calls = openUvStub({ left: 5 });
  await openUvRows(env, { allowFetch: true });
  check("fewer than 10 left: stops after that call", calls.length, 1);
  tick(T0 + 3 * 3600000);
  await openUvRows(env, { allowFetch: true });
  check("...and stays stopped three hours later", calls.length, 1);

  tick(T0);
  env = { OPENUV_API_KEY: "k", WEATHER: memKv() };
  calls = openUvStub({ status: 401, body: { error: "Invalid token" } });
  await openUvRows(env, { allowFetch: true });
  tick(T0 + 3 * 3600000);
  await openUvRows(env, { allowFetch: true });
  check("401: one call, then stopped", calls.length, 1);

  console.log("\nfetchUv — where OpenUV.io sits in the chain:");
  tick(T0);
  const chain = ({ daily }) => {
    const calls = [];
    globalThis.fetch = async (u) => {
      const url = String(u); calls.push(url);
      if (url.includes("UVHOURLY")) return notFound();
      if (host(url) === "uvindexapi.com") return json({ ok: false }, 503);
      if (url.includes("UVDAILY")) return json(daily);
      if (host(url) === "api.openuv.io") return new Response(JSON.stringify(OPENUV_DEC02), { headers: { "x-ratelimit-remaining": "40" } });
      throw new Error(url);
    };
    return calls;
  };
  calls = chain({ daily: EPA_DAILY });
  const todayDaily = await fetchUv({ env: { OPENUV_API_KEY: "k", WEATHER: memKv() }, allowOpenUvFetch: true });
  check("EPA daily peak for today wins over OpenUV.io", { daily: todayDaily.daily, source: todayDaily.source, openuv: calls.some((u) => host(u) === "api.openuv.io") }, { daily: { date: "2026-12-02", peak: 4 }, source: undefined, openuv: false });
  const STALE = [{ ZIP_CODE: "77532", UV_INDEX: "4", DATE: "Nov/30/2026" }];
  calls = chain({ daily: STALE });
  const ou = await fetchUv({ env: { OPENUV_API_KEY: "k", WEATHER: memKv() }, allowOpenUvFetch: true });
  check("EPA daily stale → OpenUV.io rows", { source: ou.source, noon: ou.hourly.find((e) => e.date === "2026-12-02" && e.hour === 12)?.value }, { source: "openuv", noon: 4 });
  calls = chain({ daily: STALE });
  const cold = await fetchUv({ env: { OPENUV_API_KEY: "k", WEATHER: memKv() } });
  check("cold warm, no OpenUV cache → stale EPA daily, no OpenUV call", { daily: cold.daily?.date, openuv: calls.some((u) => host(u) === "api.openuv.io") }, { daily: "2026-11-30", openuv: false });
} finally {
  globalThis.fetch = realFetch;
  Date.now = realNow;
}

console.log("\nfetchWeather — fetches NWS sky cover only for OpenUV.io, and applies it:");
{
  const G = "https://api.weather.gov/gridpoints/HGX/75,101";
  const overcast = { properties: { skyCover: { values: [{ validTime: "2026-12-02T06:00:00+00:00/PT24H", value: 95 }] } } };
  const run = async ({ alt, grid }) => {
    const calls = [];
    globalThis.fetch = async (u) => {
      const url = String(u); calls.push(url);
      const j = (b, st = 200) => new Response(JSON.stringify(b), { status: st, headers: { "content-type": "application/json", "x-ratelimit-remaining": "40" } });
      if (url.includes("/points/")) return j({ properties: { forecast: "https://api.weather.gov/f", forecastHourly: "https://api.weather.gov/h", forecastGridData: G } });
      if (url === "https://api.weather.gov/f" || url === "https://api.weather.gov/h") return j({ properties: { periods: [] } });
      if (url.includes("/alerts/active")) return j({ features: [] });
      if (url.includes("UVHOURLY")) return j({ error: "x" }, 404);
      if (host(url) === "uvindexapi.com") return alt ? j(UVAPI_DEC02) : j({ ok: false }, 503);
      if (url.includes("UVDAILY")) return j([{ ZIP_CODE: "77532", UV_INDEX: "4", DATE: "Nov/30/2026" }]);
      if (host(url) === "api.openuv.io") return j(OPENUV_DEC02);
      if (url === G) return grid ? j(grid) : j({}, 500);
      return j({}, 404);
    };
    tick(T0);
    try {
      return { data: await fetchWeather({ OPENUV_API_KEY: "k", WEATHER: memKv() }, { cron: true }), gridCalls: calls.filter((u) => u === G).length };
    } finally { globalThis.fetch = realFetch; Date.now = realNow; }
  };
  const a = await run({ grid: overcast });
  check("OpenUV + 95% cover: noon 3.517 → 1, adjusted", { noon: a.data.uv?.hourly.find((e) => e.hour === 12)?.value, adjusted: a.data.uv?.cloudAdjusted, grid: a.gridCalls }, { noon: 1, adjusted: true, grid: 1 });
  const b = await run({ grid: null });
  check("OpenUV, sky cover fails: clear-sky noon 4, not adjusted", { noon: b.data.uv?.hourly.find((e) => e.hour === 12)?.value, adjusted: b.data.uv?.cloudAdjusted }, { noon: 4, adjusted: false });
  const c = await run({ alt: true, grid: overcast });
  check("uvindexapi.com source: no sky-cover fetch, values untouched", { grid: c.gridCalls, noon: c.data.uv?.hourly.find((e) => e.hour === 12)?.value, adjusted: c.data.uv?.cloudAdjusted }, { grid: 0, noon: 4, adjusted: undefined });
}

console.log("\nOpenUV.io's numbers: named on pages, never in /api/weather or MCP:");
// Includes an hour-22 row so the fixture clock (10:20 PM CT) has a current value to leak.
const ouDay = (date) => [...day(date), { date, hour: 22, value: 3 }];
const ouH = await createHarness({ mutate: (v) => { v.weather.uv = { source: "openuv", degraded: "x", hourly: [...ouDay("2026-11-10"), ...day("2026-11-11")] }; } });
const OU_LINK = '<a href="https://www.openuv.io">OpenUV.io</a>';
for (const path of ["/uv", "/es/uv", "/", "/weather"]) {
  const html = await (await ouH.get(path, { headers: { accept: "text/html" } })).text();
  check(`${path}: links OpenUV.io`, html.includes(OU_LINK), true);
}
const ouUv = await (await ouH.get("/uv", { headers: { accept: "text/html" } })).text();
check("/uv, not adjusted: says the numbers are clear-sky", ouUv.includes("the cloud-cover forecast to adjust it is not available right now"), true);
const ouEs = await (await ouH.get("/es/uv", { headers: { accept: "text/html" } })).text();
check("/es/uv, not adjusted: says it in Spanish", ouEs.includes("el pronóstico de nubosidad para ajustarlo no está disponible"), true);
const adjH = await createHarness({ mutate: (v) => { v.weather.uv = { source: "openuv", degraded: "x", cloudAdjusted: true, hourly: [...day("2026-11-10"), ...day("2026-11-11")] }; } });
const adjUv = await (await adjH.get("/uv", { headers: { accept: "text/html" } })).text();
check("/uv, adjusted: says each hour is lowered for NWS cloud cover", adjUv.includes("this site lowers each hour for the National Weather Service&#39;s forecast cloud cover") || adjUv.includes("this site lowers each hour for the National Weather Service's forecast cloud cover"), true);
const adjMd = await (await adjH.get("/es/uv", { headers: { accept: "text/markdown" } })).text();
check("/es/uv Markdown, adjusted: says it in Spanish", adjMd.includes("este sitio reduce cada hora según la nubosidad pronosticada"), true);
check("/uv: the footer itself credits OpenUV.io", (ouUv.match(/<footer>[\s\S]*<\/footer>/) || [""])[0].includes(OU_LINK), true);
const ouApi = await (await ouH.get("/api/weather")).json();
check("/api/weather: values withheld, source says why", { current: ouApi.uv?.current, peak: ouApi.uv?.peakToday, why: /OpenUV\.io/.test(ouApi.uv?.source || "") }, { current: null, peak: null, why: true });
const mcp = async (hh, method, params) => (await (await hh.worker.fetch(new Request("https://crosbynews.com/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), hh.env, hh.ctx)).json()).result;
const cc = await mcp(ouH, "tools/call", { name: "get_current_conditions", arguments: {} });
check("MCP get_current_conditions: no uv object", cc?.structuredContent?.uv, null);
check("MCP get_current_conditions: no UV in the text", /UV index/.test(cc?.content?.[0]?.text || ""), false);
const ctlH = await createHarness({ mutate: (v) => { v.weather.uv = { source: "uvindexapi", degraded: "x", hourly: [...ouDay("2026-11-10"), ...day("2026-11-11")] }; } });
const brief = await mcp(ouH, "prompts/get", { name: "crosby_briefing", arguments: {} });
check("MCP crosby_briefing: the prompt came back", JSON.stringify(brief || "").includes("Live Crosby, TX data"), true);
check("MCP crosby_briefing: no UV line", /UV index/.test(JSON.stringify(brief || "")), false);
const ctlBrief = await mcp(ctlH, "prompts/get", { name: "crosby_briefing", arguments: {} });
check("control: uvindexapi.com rows do reach the briefing", /UV index: 3 \(Moderate\) now/.test(JSON.stringify(ctlBrief || "")), true);
const ctl = await mcp(ctlH, "tools/call", { name: "get_current_conditions", arguments: {} });
check("control: the same rows from uvindexapi.com do reach MCP", ctl?.structuredContent?.uv?.current, 3);

console.log(failed ? `\n${failed} check(s) failed` : "\nall UV fallback checks passed");
process.exit(failed ? 1 : 0);
