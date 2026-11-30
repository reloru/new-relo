// Pin the tropical outlook's refresh cadence and the publish date the page,
// its Markdown and the MCP tool print, at fixed clocks on both sides of NHC's
// routine-outlook season (May 15 – Nov 30, Central time).
//
// Before 2026-12-01 the cron refreshed daily from December through May, so
// the green panel's "checks again about every hour" was false for half the
// year, May 15–31 was polled as off-season, and nothing said when NHC
// published the outlook the page described.
//
// Run: node scripts/test-tropics.mjs

import { createHarness, freezeClock } from "./lib/harness.mjs";
import { tropicsDue, inRoutineOutlookSeason, TROPICS_MAX_AGE_MS } from "../src/features/tropics.js";
import { mcpCallTool } from "../src/mcp/server.js";

let failures = 0;
function check(label, ok, detail = "") {
  if (!ok) failures++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok && detail) console.log(`          ${String(detail).slice(0, 600)}`);
}
const at = (iso) => Date.parse(iso);

console.log("\nTropics cadence and outlook date:\n");

// --- the cron's refresh decision -------------------------------------------

check("max age is one hour", TROPICS_MAX_AGE_MS === 3600000, TROPICS_MAX_AGE_MS);
check("no entry → due", tropicsDue(null, at("2026-12-01T18:00:00Z")) === true);
check("entry without a storms array → due", tropicsDue({ updated: "2026-12-01T17:30:00Z" }, at("2026-12-01T18:00:00Z")) === true);
check("unparseable updated → due", tropicsDue({ storms: [], updated: "nope" }, at("2026-12-01T18:00:00Z")) === true);
for (const [label, now] of [
  ["Dec 1 (off-season)", "2026-12-01T18:00:00Z"],
  ["May 16 (routine season, before June)", "2027-05-16T18:00:00Z"],
  ["Aug 20 (peak season)", "2027-08-20T18:00:00Z"],
]) {
  const n = at(now);
  check(`${label}: 59 minutes old → not due`, tropicsDue({ storms: [], updated: new Date(n - 59 * 60000).toISOString() }, n) === false);
  check(`${label}: 61 minutes old → due`, tropicsDue({ storms: [], updated: new Date(n - 61 * 60000).toISOString() }, n) === true);
}

// --- the season boundary, by the Central-time date -------------------------

check("Nov 30 11:30 PM CST (Dec 1 05:30 UTC) is in season", inRoutineOutlookSeason(new Date("2026-12-01T05:30:00Z")) === true);
check("Dec 1 12:30 AM CST (06:30 UTC) is off-season", inRoutineOutlookSeason(new Date("2026-12-01T06:30:00Z")) === false);
check("May 14 11:30 PM CDT (May 15 04:30 UTC) is off-season", inRoutineOutlookSeason(new Date("2027-05-15T04:30:00Z")) === false);
check("May 15 12:30 AM CDT (05:30 UTC) is in season", inRoutineOutlookSeason(new Date("2027-05-15T05:30:00Z")) === true);

// --- what the page, the Markdown and the MCP tool say -----------------------

const quiet = { updated: "2026-12-01T17:55:00.000Z", storms: [], otherBasins: [], disturbances: [], outlookIssued: "2026-11-30T11:14:48.000Z" };
const h = await createHarness({ mutate: (v) => { v.tropics = quiet; } });

async function text(path, init) {
  const r = await h.get(path, init);
  return { status: r.status, body: await r.text() };
}

// Off-season: Dec 1, noon CST.
freezeClock(at("2026-12-01T18:00:00Z"));
{
  const en = await text("/tropics", { headers: { accept: "text/html" } });
  check("/tropics 200", en.status === 200, en.status);
  check(
    "/tropics prints the publish time as a <time>",
    en.body.includes(`The National Hurricane Center&#39;s latest Atlantic outlook was published <time datetime="2026-11-30T11:14:48.000Z">Nov 30, 2026, 5:14 AM CT</time>.`) ||
      en.body.includes(`The National Hurricane Center's latest Atlantic outlook was published <time datetime="2026-11-30T11:14:48.000Z">Nov 30, 2026, 5:14 AM CT</time>.`),
    en.body.match(/<p class="basin-note">[^]*?<\/p>/)?.[0]
  );
  check(
    "/tropics says off-season outlooks can be weeks old",
    en.body.includes("From December 1 to May 14 the National Hurricane Center issues no routine Atlantic outlook, only a special one when a disturbance needs it, so the latest can be weeks old."),
  );
  check("/tropics still says it checks about every hour", en.body.includes("This page checks again about every hour."));

  const es = await text("/es/tropics", { headers: { accept: "text/html" } });
  check(
    "/es/tropics prints the publish time as a <time>",
    es.body.includes(`La perspectiva del Atlántico más reciente del Centro Nacional de Huracanes se publicó el <time datetime="2026-11-30T11:14:48.000Z">30 nov 2026, 5:14 a.m. CT</time>.`),
    es.body.match(/<p class="basin-note">[^]*?<\/p>/)?.[0]
  );
  check(
    "/es/tropics off-season sentence",
    es.body.includes("Del 1 de diciembre al 14 de mayo el Centro Nacional de Huracanes no emite perspectivas rutinarias del Atlántico, solo especiales cuando alguna perturbación lo amerita, así que la más reciente puede tener semanas."),
  );

  const md = await text("/tropics?format=md");
  check(
    "/tropics Markdown prints the publish time",
    md.body.includes("_The National Hurricane Center's latest Atlantic outlook was published Nov 30, 2026, 5:14 AM CT. From December 1 to May 14 the National Hurricane Center issues no routine Atlantic outlook, only a special one when a disturbance needs it, so the latest can be weeks old._"),
    md.body
  );

  const r = await mcpCallTool("get_tropical_outlook", {}, h.env);
  const t = r?.content?.[0]?.text ?? "";
  check(
    "get_tropical_outlook names the publish time",
    t.includes("NHC published this outlook Nov 30, 2026, 5:14 AM CT (2026-11-30T11:14:48.000Z). NHC issues no routine Atlantic outlook from December 1 to May 14, only a special one when a disturbance needs it, so the latest can be weeks old."),
    t
  );
  check("get_tropical_outlook says no 'all clear'", !/all.clear/i.test(t), t);
  check("get_tropical_outlook quiet text", t.startsWith("No active tropical systems in the Atlantic basin and no areas under watch for development."), t);
}

// In season: Aug 20, noon CDT. No off-season sentence.
freezeClock(at("2027-08-20T17:00:00Z"));
{
  const en = await text("/tropics", { headers: { accept: "text/html" } });
  check("in season: publish time still printed", en.body.includes(`<time datetime="2026-11-30T11:14:48.000Z">Nov 30, 2026, 5:14 AM CT</time>.`));
  check("in season: no off-season sentence", !en.body.includes("From December 1 to May 14"));
  const r = await mcpCallTool("get_tropical_outlook", {}, h.env);
  const t = r?.content?.[0]?.text ?? "";
  check("in season: MCP text has no off-season sentence", t.endsWith("NHC published this outlook Nov 30, 2026, 5:14 AM CT (2026-11-30T11:14:48.000Z)."), t);
}

// No publish time (an entry written before the field existed): no sentence about it.
{
  delete quiet.outlookIssued;
  h.kv.store.set("tropics", JSON.stringify(quiet));
  const en = await text("/tropics", { headers: { accept: "text/html" } });
  check("no outlookIssued → no publish sentence", !en.body.includes("latest Atlantic outlook was published"));
}

// --- the real cron asks NHC only when the entry is over an hour old ---------
// Every upstream fails here (each refresh has its own try/catch), so the only
// observable is which hosts the tick tried.
{
  const { pathToFileURL } = await import("node:url");
  const { scheduled } = await import(pathToFileURL(new URL("../src/cron.js", import.meta.url).pathname).href);
  const tick = async (ageMin, nowIso) => {
    const n = at(nowIso);
    freezeClock(n);
    h.kv.store.set("tropics", JSON.stringify({ ...quiet, updated: new Date(n - ageMin * 60000).toISOString() }));
    const asked = [];
    globalThis.fetch = async (u) => {
      asked.push(typeof u === "string" ? u : u.url);
      throw new Error("offline");
    };
    const err = console.error;
    console.error = () => {};
    try {
      await scheduled({}, h.env, h.ctx);
    } finally {
      console.error = err;
    }
    return asked.some((u) => new URL(u).hostname === "www.nhc.noaa.gov");
  };
  check("cron, Dec 1, entry 2 hours old → asks NHC", (await tick(120, "2026-12-01T18:00:00Z")) === true);
  check("cron, Dec 1, entry 30 minutes old → does not ask NHC", (await tick(30, "2026-12-01T18:00:00Z")) === false);
  check("cron, May 16, entry 2 hours old → asks NHC", (await tick(120, "2027-05-16T18:00:00Z")) === true);
}

console.log(failures ? `\n${failures} FAILED\n` : "\nAll passed.\n");
process.exit(failures ? 1 : 0);
