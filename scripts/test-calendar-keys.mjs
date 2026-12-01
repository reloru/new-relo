// /calendar key dates: which events count, how days merge into a break, and
// what the page says about the feed's range. Expected values are written out
// by hand.
//
// Run: node scripts/test-calendar-keys.mjs

import { createHarness, freezeClock } from "./lib/harness.mjs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SRC = new URL("../src/", import.meta.url).pathname;
const C = await import(pathToFileURL(join(SRC, "features/calendar.js")).href);

const failures = [];
const eq = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };
const ok = (cond, what) => { if (!cond) failures.push(what); };

const day = (iso) => Date.parse(`${iso}T00:00:00Z`);
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
const allDay = (iso, summary, endIso) => ({ summary, location: "", start: day(iso), allDay: true, end: endIso ? day(endIso) : null });
const NOW = Date.parse("2026-11-11T15:00:00Z"); // 9 AM CST, Nov 11

// --- classification -----------------------------------------------------------
eq(
  ["NO SCHOOL!", "NO SCHOOL- THANKSGIVING BREAK!", "Winter Break", "EARLY RELEASE!", "Early Dismissal", "End of Grading Period for Semester 1", "FIRST DAY OF SCHOOL!", "Last Day of School", "Student Holiday"].map(C.keyDateKind),
  ["noSchool", "noSchool", "noSchool", "earlyRelease", "earlyRelease", "gradingEnd", "firstDay", "lastDay", "noSchool"],
  "the patterns name each kind",
);
eq(
  ["NES 12 Days of Christmas", "CMS Dance Team Winter Field Trip", "Veteran's Day", "Texas Independence Day", "STAAR/EOC Test- MakeUps", "Spring Picture Day"].map(C.keyDateKind),
  [null, null, null, null, null, null],
  "look-alikes and observances are not key dates",
);

// --- days an event covers -------------------------------------------------------
eq(C.eventDays(allDay("2027-03-15", "Spring Break", "2027-03-20")).map(ymd), ["2027-03-15", "2027-03-16", "2027-03-17", "2027-03-18", "2027-03-19"], "an all-day DTEND is exclusive: Mar 15 → Mar 20 covers the 15th through the 19th");
eq(C.eventDays(allDay("2026-11-13", "NO SCHOOL!", "2026-11-14")).map(ymd), ["2026-11-13"], "a one-day event with its exclusive end is one day");
eq(C.eventDays(allDay("2026-11-13", "NO SCHOOL!")).map(ymd), ["2026-11-13"], "no end is one day");

// --- merging and naming ---------------------------------------------------------
const events = [
  allDay("2026-11-10", "NO SCHOOL!"), // yesterday: dropped
  allDay("2026-11-13", "NO SCHOOL!"),
  allDay("2026-11-20", "NO SCHOOL!"),
  ...["23", "24", "25", "26", "27"].map((d) => allDay(`2026-11-${d}`, "NO SCHOOL- THANKSGIVING BREAK!")),
  allDay("2026-12-17", "EARLY RELEASE!"),
  allDay("2026-12-17", "End of Grading Period for Semester 1"),
  allDay("2026-12-18", "NO SCHOOL-WINTER BREAK!"),
  allDay("2026-12-18", "Winter Break"),
  allDay("2026-12-19", "Winter Break", "2026-12-22"), // a multi-day event overlapping the daily ones
  allDay("2026-12-22", "NO SCHOOL-WINTER BREAK!"),
  allDay("2027-03-15", "Spring Break", "2027-03-20"),
  { summary: "EARLY RELEASE!", location: "", start: Date.parse("2027-01-15T12:30:00Z"), allDay: false, end: null },
];
const keys = C.keyDates(events, NOW).map((k) => [k.kind, ymd(k.from), ymd(k.to), k.name]);
eq(keys, [
  ["noSchool", "2026-11-13", "2026-11-13", null],
  ["noSchool", "2026-11-20", "2026-11-20", null],
  ["noSchool", "2026-11-23", "2026-11-27", "thanksgiving"],
  ["earlyRelease", "2026-12-17", "2026-12-17", null],
  ["gradingEnd", "2026-12-17", "2026-12-17", null],
  ["noSchool", "2026-12-18", "2026-12-22", "winter"],
  ["earlyRelease", "2027-01-15", "2027-01-15", null],
  ["noSchool", "2027-03-15", "2027-03-19", "spring"],
], "days merge into breaks only when consecutive, past days drop, duplicates collapse");
eq(C.keyDateText(C.keyDates(events, NOW)[2], "en"), { label: "Thanksgiving Break (no school)", when: "Mon, Nov 23, 2026 – Fri, Nov 27, 2026" }, "English range text");
eq(C.keyDateText(C.keyDates(events, NOW)[0], "es"), { label: "Sin clases", when: "vie, 13 de nov de 2026" }, "Spanish single-day text");

// --- on the page ----------------------------------------------------------------
const h = await createHarness();
for (const [path, accept, wants] of [
  ["/calendar", "text/html", ["<h2>Key dates</h2>", "<strong>Winter Break (no school):</strong> <time datetime=\"2026-12-18\">", "currently runs through"]],
  ["/es/calendar", "text/html", ["<h2>Fechas clave</h2>", "Vacaciones de Acción de Gracias (sin clases)"]],
  ["/calendar", "text/markdown", ["## Key dates", "- **Thanksgiving Break (no school):** Mon, Nov 23, 2026 – Fri, Nov 27, 2026"]],
]) {
  const body = await (await h.get(path, { headers: { accept } })).text();
  for (const w of wants) ok(body.includes(w), `${path} (${accept}): expected ${JSON.stringify(w)}`);
}

// --- Event markup: real events only, at the venue the feed gives ---
{
  const at = (iso) => Date.parse(iso);
  const html = C.jsonldEvents([
    { summary: "CMS 7th Grade Boys Basketball @ Cleveland MS", location: "Cleveland Middle School, 2000 E Houston St, Cleveland, TX 77327, USA", start: at("2026-12-01T17:00:00Z"), end: at("2026-12-01T19:00:00Z"), allDay: false },
    { summary: "End of Grading Period", location: "", start: at("2026-12-18T00:00:00Z"), end: null, allDay: true },
    { summary: "National Special Education Day", location: "", start: at("2026-12-02T00:00:00Z"), end: null, allDay: true },
    { summary: "Board Meeting", location: "", start: at("2026-12-14T18:00:00Z"), end: null, allDay: false },
  ], "en");
  const graph = JSON.parse(html.replace(/^<script type="application\/ld\+json">/, "").replace(/<\/script>$/, ""))["@graph"];
  eq(graph.length, 1, "Event markup: only the timed entry with a venue is an Event");
  eq(graph[0].name, "CMS 7th Grade Boys Basketball @ Cleveland MS", "Event markup: the away game");
  eq(graph[0].location, { "@type": "Place", name: "Cleveland Middle School", address: "Cleveland Middle School, 2000 E Houston St, Cleveland, TX 77327, USA" }, "Event markup: the venue as the feed gives it, not Crosby");
  eq(graph[0].startDate, "2026-12-01T17:00:00", "Event markup: floating local start");
  ok(!html.includes('"addressLocality":"Crosby"'), "Event markup: no event is placed in Crosby by default");
  eq(C.jsonldEvents([{ summary: "End of Grading Period", location: "", start: at("2026-12-18T00:00:00Z"), end: null, allDay: true }], "en"), "", "Event markup: none when nothing qualifies");
}

// --- upcoming list: compared in the feed's Central clock (2026-12-01 audit, DATA-5) ---
// Floating times are stored as if UTC: "Nov 30 3:00 PM" is Date.UTC(2026, 10, 30, 15).
{
  const timed = (summary, startIso, endIso) => ({ summary, location: "", start: Date.parse(`${startIso}Z`), allDay: false, end: endIso ? Date.parse(`${endIso}Z`) : null });
  const list = [
    allDay("2026-11-30", "All-day Nov 30"),
    allDay("2026-12-01", "All-day Dec 1"),
    allDay("2026-11-28", "Three days Nov 28-30", "2026-12-01"),
    allDay("2026-11-29", "Three days Nov 29-Dec 1", "2026-12-02"),
    timed("Timed Nov 30 3:00-3:30 PM", "2026-11-30T15:00:00", "2026-11-30T15:30:00"),
    timed("Timed Nov 30 5:30 PM, no end", "2026-11-30T17:30:00"),
    timed("Timed Dec 1 7:00 AM, no end", "2026-12-01T07:00:00"),
  ];
  const at = (instant) => C.upcomingEvents(list, Date.parse(instant)).map((e) => e.summary);
  eq(at("2026-11-30T21:30:00Z"), ["Three days Nov 28-30", "Three days Nov 29-Dec 1", "All-day Nov 30", "Timed Nov 30 5:30 PM, no end", "All-day Dec 1", "Timed Dec 1 7:00 AM, no end"], "upcoming at 3:30 PM CST Nov 30: the 3:00-3:30 PM entry has just ended");
  eq(at("2026-11-30T21:29:00Z"), ["Three days Nov 28-30", "Three days Nov 29-Dec 1", "All-day Nov 30", "Timed Nov 30 3:00-3:30 PM", "Timed Nov 30 5:30 PM, no end", "All-day Dec 1", "Timed Dec 1 7:00 AM, no end"], "upcoming at 3:29 PM CST Nov 30: the 3:00-3:30 PM entry is on");
  eq(at("2026-11-30T21:31:00Z").includes("Timed Nov 30 3:00-3:30 PM"), false, "upcoming at 3:31 PM CST Nov 30: the 3:00-3:30 PM entry is gone");
  eq(at("2026-12-01T00:29:00Z").includes("Timed Nov 30 5:30 PM, no end"), true, "a timed entry with no end stays an hour: 6:29 PM CST");
  eq(at("2026-12-01T00:31:00Z").includes("Timed Nov 30 5:30 PM, no end"), false, "a timed entry with no end stays an hour: gone at 6:31 PM CST");
  eq(at("2026-12-01T08:13:00Z"), ["Three days Nov 29-Dec 1", "All-day Dec 1", "Timed Dec 1 7:00 AM, no end"], "upcoming at 2:13 AM CST Dec 1: nothing that ended on Nov 30");
  eq(at("2026-12-01T18:01:00Z"), ["Three days Nov 29-Dec 1", "All-day Dec 1"], "upcoming at 12:01 PM CST Dec 1: today's all-day entries stay past noon");
  eq(at("2026-12-02T05:59:00Z"), ["Three days Nov 29-Dec 1", "All-day Dec 1"], "upcoming at 11:59 PM CST Dec 1: today's all-day entries stay to the end of the day");
  eq(at("2026-12-02T06:01:00Z"), [], "upcoming at 12:01 AM CST Dec 2: Dec 1's entries are gone");
  // Daylight time (CDT, UTC-5): all-day May 4 lasts until midnight CDT, 05:00 UTC May 5.
  const may = [allDay("2027-05-04", "All-day May 4"), timed("Timed May 4 6:00-7:00 PM", "2027-05-04T18:00:00", "2027-05-04T19:00:00")];
  const inMay = (instant) => C.upcomingEvents(may, Date.parse(instant)).map((e) => e.summary);
  eq(inMay("2027-05-04T23:59:00Z"), ["All-day May 4", "Timed May 4 6:00-7:00 PM"], "CDT: 6:59 PM May 4, the 6-7 PM entry is on");
  eq(inMay("2027-05-05T00:01:00Z"), ["All-day May 4"], "CDT: 7:01 PM May 4, the 6-7 PM entry is gone, the all-day one stays");
  eq(inMay("2027-05-05T04:59:00Z"), ["All-day May 4"], "CDT: 11:59 PM May 4, the all-day entry stays");
  eq(inMay("2027-05-05T05:01:00Z"), [], "CDT: 12:01 AM May 5, the all-day entry is gone");
  eq(C.centralWallClock(Date.parse("2026-12-01T18:01:00Z")), Date.parse("2026-12-01T12:01:00Z"), "Central wall clock in CST");
  eq(C.centralWallClock(Date.parse("2027-05-05T05:01:00Z")), Date.parse("2027-05-05T00:01:00Z"), "Central wall clock in CDT, past midnight");
}

// --- refresh cadence: about every three hours (2026-12-01 audit, DATA-6) ---
{
  const stored = { updated: "2026-12-01T06:00:00.000Z", events: [] };
  eq(C.calendarDue(stored, Date.parse("2026-12-01T08:59:00Z")), false, "a 2 h 59 min old calendar is not refreshed");
  eq(C.calendarDue(stored, Date.parse("2026-12-01T09:01:00Z")), true, "a 3 h 01 min old calendar is refreshed");
  eq(C.calendarDue(null, Date.parse("2026-12-01T09:01:00Z")), true, "a missing calendar is fetched");
  eq(C.calendarDue({ updated: "2026-12-01T08:00:00.000Z" }, Date.parse("2026-12-01T08:01:00Z")), true, "a calendar with no event list is fetched");
  eq(C.calendarDue({ events: [] }, Date.parse("2026-12-01T08:01:00Z")), true, "a calendar with no stamp is fetched");
}
// The real cron asks Crosby ISD only when the stored copy is over three hours
// old. Every upstream fails here, so the only observable is which hosts the
// tick tried.
{
  const { scheduled } = await import(pathToFileURL(join(SRC, "cron.js")).href);
  const ch = await createHarness();
  const cal = JSON.parse(ch.kv.store.get("calendar"));
  const tick = async (ageMin) => {
    const now = Date.parse("2026-12-01T18:00:00Z");
    freezeClock(now);
    ch.kv.store.set("calendar", JSON.stringify({ ...cal, updated: new Date(now - ageMin * 60000).toISOString() }));
    const asked = [];
    globalThis.fetch = async (u) => { asked.push(typeof u === "string" ? u : u.url); throw new Error("offline"); };
    const err = console.error;
    console.error = () => {};
    try { await scheduled({}, ch.env, ch.ctx); } finally { console.error = err; }
    return asked.some((u) => new URL(u).hostname === "www.crosbyisd.org");
  };
  eq(await tick(181), true, "cron: a calendar 3 h 01 min old is fetched");
  eq(await tick(179), false, "cron: a calendar 2 h 59 min old is not fetched");
}

if (failures.length) {
  console.error(`\nCalendar key-date checks failed (${failures.length}):\n  ${failures.join("\n  ")}\n`);
  process.exit(1);
}
console.log("Calendar key dates OK — tested patterns only, exclusive all-day ends, breaks merged and named, past days dropped, both languages.");
process.exit(0);
