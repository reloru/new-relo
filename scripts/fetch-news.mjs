#!/usr/bin/env node
// Fetch local news for Crosby, TX (+ nearby towns), filter for relevance,
// down-rank crime, and write the result to the WEATHER KV "news" key.
//
// WHY THIS RUNS OUTSIDE THE WORKER: Google News RSS is the only source with real
// Crosby coverage, but it hard-blocks Cloudflare Worker datacenter IPs (503).
// A Claude routine / session environment is NOT blocked, so this script runs
// there on a daily schedule, and the Worker just serves /news from the KV key
// it writes. No API key needed.
//
//   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/fetch-news.mjs
//
// (CLOUDFLARE_API_TOKEN needs Workers KV Storage:Edit — the deploy token has it.)

import { pathToFileURL } from "node:url";
import { judgeHeadlines, aiDecision, staleEventIndexes, aiEnabled } from "./news-ai.mjs";

const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
const NS_ID = process.env.WEATHER_KV_ID || "da96de7daed84b69b32778058b374d5f"; // WEATHER namespace
const KV_KEY = "news";
const MAX_AGE_DAYS = 45;
// Incident slots on /news: one per (tier, crime family). Raised 2 -> 3. Nearby-town
// incidents sort after core-Crosby ones, so they take a slot only if one is free.
const MAX_INCIDENTS = 3;

// Google News RSS search queries (Crosby core + nearby towns). Each is gated
// for relevance after fetching, so broad queries are fine.
const QUERIES = [
  '"Crosby, Texas"',
  '"Crosby ISD" OR "Crosby High School" OR "Crosby Cougars"',
  'Crosby Texas (Harris County OR community OR fire OR flood OR road OR school OR business OR storm OR festival)',
  '"Barrett Station" OR "Crosby-area"',
  '(Huffman OR Atascocita OR Channelview OR Highlands OR Baytown) Texas "Harris County"',
];

// A headline counts as core-Crosby if it has one of these strong tokens...
const REQUIRE = [
  "crosby, texas", "crosby, tx", "crosby isd", "crosby-area", "crosby area",
  "crosby high", "crosby cougars", "crosby, harris county", "near crosby", "in crosby", "77532",
];
// ...or a bare "crosby" plus Texas/Houston-area context.
const CONTEXT = ["texas", " tx", "harris county", "houston", "77532", "newport", "barrett station"];
// Nearby towns (ranked below core); each needs Texas-area context.
const NEAR = ["huffman", "highlands", "baytown", "atascocita", "channelview", "kingwood", "dayton"];
const NEAR_CONTEXT = ["texas", " tx ", "harris county", "chambers county", "liberty county", "houston", "77532", "crosby"];
// Hard rejects: famous "Crosby" people / other-state Crosbys.
const REJECT = [
  "crosby, minnesota", "crosby, mn", "crosby, north dakota", "crosby, liverpool", "crosby, merseyside",
  "david crosby", "sidney crosby", "bing crosby", "norm crosby", "maxx crosby", "crosby stills",
  "jeff crosby", "crosby county",
];
// Other-place "Crosby" disambiguation, matched on WORD boundaries (not substrings)
// so a short token like "uk" can't fire on "truck"/"Duke"/"Luke". Three distinct
// places bleed into the feed and must be excluded:
//   - Crosby, MERSEYSIDE (England) — a town near Liverpool/Waterloo/Sefton;
//   - Crosby HIGH SCHOOL in WATERBURY, Connecticut (matches REQUIRE "crosby high");
//   - CROSBYTON, Texas — a different TX town that contains the substring "crosby".
// Caveat: "england" will also reject a TX story that mentions "New England"; rare
// enough to accept given these places otherwise rank straight into the feed.
const GEO_REJECT = [
  "waterbury", "crosbyton", "uk", "england", "britain", "british", "liverpool",
  "waterloo", "sefton", "merseyside", "cumbria", "lancashire", "scunthorpe", "lincolnshire",
  // St. Louis, Missouri has a "Barrett Station Road" too; its TV outlets' bylines
  // ("... Barrett Station Road ... - KSDK") otherwise rank straight in as core.
  "ksdk", "kmov",
];
const GEO_RE = new RegExp("\\b(?:" + GEO_REJECT.join("|") + ")\\b", "i");
// Obituaries / funeral-home noise — dropped entirely.
const SOFT_DROP = ["obituary", "obituaries", "funeral home", "legacy.com", "in memoriam"];
// Police-blotter / report-index boilerplate — a date-range digest title like
// "For Reports Between June 2, 2026 (0600) & June 3, 2026 (0600)" (City of
// Baytown posts these) is an index page, not a story. High-precision phrases
// only: "for reports between" anchored at the start, "police blotter"
// anywhere. /news leans community, and a blotter index is exactly what it
// shouldn't carry.
const BLOTTER_RE = /^\s*for reports between\b|\bpolice blotter\b/i;
// Grief / aftermath follow-ups to a tragedy — emotional reactions, not new
// incidents. Dropped entirely so one death doesn't spawn a string of vigil /
// "family mourns" rewrites that crowd out community news. High-precision phrases
// only (bare "memorial" / "tribute" are too broad and would catch real features).
const AFTERMATH = [
  "family mourns", "mourning", "vigil", "candlelight", "gofundme", "go fund me",
  "celebration of life", "laid to rest", "rest in peace", "darker place",
  "memorial service", "loved ones", "grieving",
];
// Real-estate listings (addresses + realtor sites) — not news, dropped.
const RE_ADDRESS = /^\s*\d{2,6}\s+\w+.*\b(trl|trail|dr|drive|st|street|ln|lane|ct|court|rd|road|blvd|ave|avenue|way|cir|circle|pl|place|pkwy|hwy|loop|cv|cove|ridge|run|bend|xing|crossing|point|pointe)\b/i;
const REALTOR = ["zillow", "realtor.com", "redfin", "trulia", "homes.com", "har.com", "movoto", "sq ft", "sqft", "for sale - "];
// Crime/accident terms — down-ranked below community news (not hidden, just
// sorted lower and capped). Matched on WORD boundaries, not as substrings, so
// benign headlines don't get mis-tagged: "dead" won't fire on "deadline",
// "spill" on "spillway", "raid" on "braid". CRIME_WORDS match as whole words;
// CRIME_STEMS match as a prefix to catch inflections (stabbing, burglary,
// evacuated). True homonyms ("shot" the photo vs. the gun, "body" of work) can
// still slip through — acceptable, since incidents are only down-ranked.
const CRIME_WORDS = [
  "shooting", "shootout", "shot", "murder", "homicide", "killed", "kills", "dead",
  "death", "deadly", "dies", "died", "crash", "wreck", "collision", "fatal",
  "rollover", "trapped", "hurt", "charged", "charges", "suspect", "accused",
  "alleged", "improper", "guilty", "sentenced", "convicted", "bomb", "assault",
  "robbery", "dwi", "dui", "cruelty", "abuse", "horrific", "starving", "raid",
  "missing", "leak", "spill", "standoff", "armed", "gunman", "indicted", "hazmat",
  "manhunt", "fighting ring", "gunfire", "gunshot", "gunshots", "shots fired",
];
const CRIME_STEMS = ["stabb", "burglar", "drown", "overturn", "injur", "seiz", "evacuat", "cockfight", "arrest"];
const reEsc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CRIME_RE = new RegExp(
  "\\b(?:" + CRIME_WORDS.map(reEsc).join("|") + ")\\b|\\b(?:" + CRIME_STEMS.map(reEsc).join("|") + ")",
  "i"
);

// The five named entities Google News actually emits. An unknown name (&nbsp;,
// &mdash;) is left verbatim, as it was before.
const HTML_ENTITIES = { quot: '"', apos: "'", amp: "&", lt: "<", gt: ">" };

// ONE pass, deliberately — do not split this back into a chain of .replace()s.
// Decoding in stages lets an earlier stage's OUTPUT be re-scanned by a later
// one: `&amp;` used to decode to `&` before `&lt;`/`&gt;` ran, so a title
// containing `&amp;lt;script&amp;gt;` collapsed to a live `<script>`
// (CodeQL js/double-escaping, alert #4). String.replace never re-examines its
// own replacement text, so a single regex over the whole string decodes each
// entity exactly one level and that collapse becomes impossible.
// It matters because titles reach markdown UNESCAPED — src/features/home.js
// emits `- [${n.title}](${n.link})` verbatim — so the Worker's esc() on the
// HTML path is not a backstop here.
function decodeEntities(s) {
  return String(s ?? "")
    .replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1")
    .replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z]+));/g, (m, dec, hex, name) => {
      if (dec !== undefined) return String.fromCharCode(+dec);
      if (hex !== undefined) return String.fromCharCode(parseInt(hex, 16));
      const v = HTML_ENTITIES[name.toLowerCase()];
      return v === undefined ? m : v;
    })
    .trim();
}

function parseRssItems(xml) {
  const items = [];
  for (const b of xml.split(/<item>/i).slice(1)) {
    const seg = b.split(/<\/item>/i)[0];
    const pick = (tag) => {
      const m = seg.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m ? decodeEntities(m[1]) : "";
    };
    const title = pick("title");
    const link = pick("link");
    if (title && link) items.push({ title, link, pubDate: pick("pubDate"), source: pick("source") });
  }
  return items;
}

// Hard rejects shared by areaTier() and areaCandidate(): famous Crosbys, other-place
// Crosbys, obituaries, blotter indexes, aftermath follow-ups, real-estate listings.
// No model overrides these.
function hardReject(title, source) {
  const t = ` ${title.toLowerCase()} `;
  const blob = `${t} ${(source || "").toLowerCase()}`;
  return (
    REJECT.some((r) => t.includes(r)) ||
    GEO_RE.test(title) || // other-place Crosbys (UK / Waterbury CT / Crosbyton)
    SOFT_DROP.some((d) => blob.includes(d)) ||
    BLOTTER_RE.test(title) || // blotter / report-index boilerplate
    AFTERMATH.some((d) => t.includes(d)) ||
    RE_ADDRESS.test(title) ||
    REALTOR.some((r) => blob.includes(r))
  );
}

// "core" (Crosby), "near" (bordering town w/ TX context), or null (exclude).
function areaTier(title, source) {
  if (hardReject(title, source)) return null;
  const t = ` ${title.toLowerCase()} `;
  const crosby = t.includes("crosby") && (REQUIRE.some((r) => t.includes(r)) || CONTEXT.some((c) => t.includes(c)));
  if (crosby || t.includes("barrett station")) return "core";
  if (NEAR.some((n) => t.includes(n)) && NEAR_CONTEXT.some((c) => t.includes(c))) return "near";
  return null;
}

// areaTier() plus "maybeCore" / "maybeNear": the headline literally names Crosby
// or a nearby town and survives every hard reject, but carries no Texas/Harris
// County context in its text ("Atascocita crash: ...", "Crosby Cougars vs ...").
// These are NOT accepted on the regex's say-so; they are kept only if the model
// clears the higher rescue bar in news-ai.mjs (and never when the model is down).
function areaCandidate(title, source) {
  const tier = areaTier(title, source);
  if (tier) return tier;
  if (hardReject(title, source)) return null;
  const t = ` ${title.toLowerCase()} `;
  if (t.includes("crosby")) return "maybeCore";
  if (NEAR.some((n) => t.includes(n))) return "maybeNear";
  return null;
}
const isCrime = (title) => CRIME_RE.test(title);

// Group an incident into a coarse "family" so the (capped) incident slots show
// DIFFERENT kinds of events — and reworded headlines about the same case (which
// share a family but few story-specific words, so fuzzy de-dup misses them)
// collapse to one slot. Highest-severity family present wins, so "charged in
// Crosby home murder" and "murder suspect identified" both read as `violence`
// and dedupe together. Coarse substring match is fine here: this only ever runs
// on items already crime-tagged by CRIME_RE, purely to bucket them.
const CRIME_FAMILIES = [
  ["violence", ["shooting", "shootout", "shot", "gunfire", "gunshot", "murder", "homicide", "killed", "kills", "death", "deadly", "dies", "died", "fatal", "assault", "robbery", "armed", "gunman", "manhunt", "bomb", "standoff", "stabb", "burglar", "cruelty", "abuse", "starving", "fighting ring", "cockfight"]],
  ["vehicle", ["crash", "wreck", "collision", "rollover", "overturn", "trapped", "dwi", "dui"]],
  ["hazard", ["fire", "leak", "spill", "hazmat", "evacuat", "drown", "seiz"]],
];
function crimeFamily(title) {
  const t = title.toLowerCase();
  for (const [fam, words] of CRIME_FAMILIES) {
    if (words.some((w) => t.includes(w))) return fam;
  }
  return "other";
}

// Drop stale event announcements: a headline that announced a then-FUTURE event
// ("Crosby HS Graduation — 7PM — Friday, May 29th, 2026") is noise once the day
// has passed. Deliberately conservative — drops only when ALL THREE hold:
//   1. an explicit month-name date parses out of the title;
//   2. pubTs < eventTs < now — published BEFORE the event, and the event is now
//      past. This ordering is the key safeguard: a crime report citing a past
//      date is spared (it was published AFTER), a next-year announcement is
//      spared (eventTs > now), and a retrospective is spared (eventTs < pubTs);
//   3. the title carries an event / scheduling cue — so a policy or news story
//      that merely mentions a future date is spared.
// Numeric dates (5/29), times (7PM) and money ($1M) are intentionally not parsed
// as dates, to avoid false positives.
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const EVENT_DATE_RE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?/gi;
const TIME_RE = /\b\d{1,2}(?::\d{2})?\s?[ap]\.?m\.?\b/i;
const EVENT_CUE = [
  "graduation", "festival", "parade", "fundraiser", "concert", "ceremony",
  "banquet", "gala", "homecoming", "reunion", "open house", "blood drive",
  "car show", "tryouts", "registration", "5k", "will be held", "to be held",
  "set for", "save the date", "join us", "rsvp", "tickets", "kicks off",
  "to take place", "this saturday", "this sunday", "this friday",
];
function parseEventDate(title, pubTs) {
  const pub = new Date(pubTs);
  let best = null;
  for (const m of title.matchAll(EVENT_DATE_RE)) {
    const mon = MONTHS[m[1].toLowerCase().slice(0, 3)];
    const day = +m[2];
    if (mon == null || day < 1 || day > 31) continue;
    const year = m[3] ? +m[3] : pub.getUTCFullYear();
    let ts = Date.UTC(year, mon, day, 23, 59, 59); // end of the event day
    // No explicit year and the date lands before publish? It's announcing the
    // NEXT occurrence (e.g. a December item for a January event) — roll forward.
    if (!m[3] && ts < pubTs) ts = Date.UTC(year + 1, mon, day, 23, 59, 59);
    if (best == null || ts > best) best = ts; // prefer the latest date in the title
  }
  return best;
}
function hasEventCue(title) {
  const t = title.toLowerCase();
  return EVENT_CUE.some((c) => t.includes(c)) || TIME_RE.test(title);
}
function stalePastEvent(title, pubTs, now) {
  const eventTs = parseEventDate(title, pubTs);
  if (eventTs == null) return false;
  if (!(pubTs < eventTs && eventTs < now)) return false; // not an announced-future, now-past event
  return hasEventCue(title);
}

// Fuzzy de-dupe: collapse near-identical headlines (same story, reworded). Topic
// words are dropped so similarity is driven by story-specific terms.
const STOP = new Set(["after", "says", "said", "with", "from", "that", "this", "over", "into", "near", "texas", "county", "harris", "crosby", "houston", "area", "home", "year", "old", "woman", "found", "your", "have", "will", "than", "what", "when"]);
const sigOf = (title) => new Set(title.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !STOP.has(w)));
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}

// Two items are one story when their signatures are close (Jaccard over 0.35),
// or, published within three days of each other, they share at least two
// story words and at least half of the shorter headline's. A rewrite site's
// longer headline ("Crosby-Area Garage Fire Sends Heavy Smoke Billowing Near
// Lake Shadows Drive Home") dilutes Jaccard to 0.29 against the original
// ("Garage fire next to home sending heavy smoke in Crosby-area
// neighborhood"); the overlap is 4 of 7 (2026-11-30 audit, DATA-2). Live, ABC13's
// title ends ", SkyEye13 shows", making it 4 of 9, so three or more shared
// words need only 40%.
const DAY_MS = 86400000;
function sameStory(a, b) {
  if (jaccard(a.sig, b.sig) > 0.35) return true;
  if (!(Math.abs(a.ts - b.ts) <= 3 * DAY_MS)) return false;
  let shared = 0;
  for (const w of a.sig) if (b.sig.has(w)) shared++;
  const ratio = shared / Math.min(a.sig.size, b.sig.size);
  return (shared >= 2 && ratio >= 0.5) || (shared >= 3 && ratio >= 0.4);
}
// Outlets that report Crosby stories first hand. When two items are one story,
// one of these wins over a site that rewrites others' reporting.
const FIRST_HAND = ["khou", "abc13", "click2houston", "kprc", "houston chronicle", "baytown sun", "community impact", "fox 26"];
const firstHand = (source) => FIRST_HAND.some((p) => String(source || "").toLowerCase().includes(p));

// Feed order, the first of a story kept unless a later copy is first-hand and
// the kept one is not, which then takes its place.
function dedupeStories(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = item.title.toLowerCase().slice(0, 70);
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = { ...item, sig: sigOf(item.title) };
    const i = out.findIndex((o) => sameStory(o, entry));
    if (i < 0) out.push(entry);
    else if (firstHand(entry.source) && !firstHand(out[i].source)) out[i] = entry;
  }
  return out.map(({ sig, ...item }) => item);
}

// Read the worker-owned editorial blocklist (article links the site owner
// nuked via the /news admin button). Returns a Set of blocked links; a missing
// key or any error yields an empty set (fail-open — never blocks the run).
async function loadBlocklist() {
  try {
    const r = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/storage/kv/namespaces/${NS_ID}/values/news_blocklist`,
      { headers: { authorization: `Bearer ${TOKEN}` } }
    );
    if (!r.ok) return new Set();
    const map = await r.json().catch(() => null);
    return new Set(map && typeof map === "object" ? Object.keys(map) : []);
  } catch {
    return new Set();
  }
}

// --- Google News fetch with retry -------------------------------------------
const QUERY_GAP_MS = 1500;

// The headline without the outlet's name or a section label. Google News ends
// every title with " - <source>". The old pattern stripped a last " - X" with
// no hyphen in X, so an outlet whose name holds one ("Star-Courier News") kept
// its name, and an outlet's own section label ("| Local") was never touched
// (2026-12-01 audit, DATA-4). Now: Google's " - <source>" when it is the
// item's source, else the old pattern; then any trailing " - <source>" or
// " | <source>" and a trailing "| Local" or "| News" label. A label in the
// middle of a headline ("'He was just a child' | Family of ...") stays.
const SECTION_LABELS = ["Local News", "Local", "News"];
function headlineOf(title, source) {
  let t = String(title ?? "").trim();
  const src = String(source ?? "").trim();
  const ownName = src ? new RegExp(`\\s+[-|]\\s+${reEsc(src)}$`, "i") : null;
  // Google's suffix names another form of the source, or there is no source:
  // the last " - X" with no hyphen in X, as before.
  if (!ownName || !ownName.test(t)) t = t.replace(/\s+-\s+[^-]+$/, "").trim();
  const tails = [...(ownName ? [ownName] : []), ...SECTION_LABELS.map((s) => new RegExp(`\\s+[-|]\\s+${reEsc(s)}$`, "i"))];
  for (let again = true; again; ) {
    again = false;
    for (const re of tails) {
      const next = t.replace(re, "").trim();
      if (next !== t && next) { t = next; again = true; }
    }
  }
  return t;
}

// One kept item as the snapshot stores it.
function storyOf({ it, tier, ts, rescued }) {
  const title = headlineOf(it.title, it.source);
  const sourceFromTitle = (it.title.match(/\s+-\s+([^-]+)$/) || [])[1];
  return {
    title,
    source: it.source || (sourceFromTitle ? sourceFromTitle.trim() : ""),
    link: it.link,
    ts,
    crime: isCrime(title),
    near: tier === "near" || tier === "maybeNear",
    ...(rescued ? { _rescued: true } : {}),
  };
}

// gnLink -> publisher link, from the stored snapshot. Empty on any failure.
async function loadResolvedLinks() {
  try {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/storage/kv/namespaces/${NS_ID}/values/${KV_KEY}`, { headers: { authorization: `Bearer ${TOKEN}` } });
    const prev = r.ok ? await r.json() : null;
    return new Map((prev?.items ?? []).filter((i) => i?.gnLink && i.link && i.link !== i.gnLink).map((i) => [i.gnLink, i.link]));
  } catch {
    return new Map();
  }
}
const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One RSS fetch. Retries 429, 5xx, network errors and 200s that aren't RSS
// (Google's "sorry" page), with exponential backoff plus jitter. Never throws.
// Returns { ok, status, text, tries }; status is the HTTP code, "network" or "not-rss".
async function fetchFeed(url, { fetchImpl = fetch, sleepImpl = defaultSleep, attempts = 4, baseMs = 5000, random = Math.random } = {}) {
  let status = "network";
  for (let t = 1; t <= attempts; t++) {
    let retryable = true;
    try {
      const r = await fetchImpl(url, { headers: { "User-Agent": "crosbynews.com news routine" } });
      status = r.status;
      if (r.ok) {
        const text = await r.text();
        if (/<rss[\s>]/i.test(text)) return { ok: true, status, text, tries: t };
        status = "not-rss";
      } else if (r.status !== 429 && r.status < 500) {
        retryable = false;
      }
    } catch {
      status = "network";
    }
    if (!retryable || t === attempts) return { ok: false, status, text: "", tries: t };
    await sleepImpl(baseMs * 2 ** (t - 1) + Math.floor(random() * baseMs));
  }
}

// --- Publisher links instead of Google News redirects -----------------------
//
// Google News gives each item a redirect link (news.google.com/rss/articles/
// <id>). A reader's tap goes through Google first, from the reader's own IP,
// and Google sometimes answers with its "automated queries" page instead
// (#294: most taps from one iPhone on 2026-11-16). The ids are the newer
// AU_yqL format and do not decode offline, so the routine asks Google once
// per item, the way Google's own article page does:
//   1. GET the article page; it carries data-n-a-sg (signature) and
//      data-n-a-ts (timestamp) for the id.
//   2. POST them to the batchexecute endpoint ("garturlreq"), which answers
//      with the publisher URL ("garturlres").
// Verified from a session container on 2026-11-17 for three live items. Any
// failure keeps the Google link: a lookup never blocks a news update.
const GN_LINK_RE = /^https:\/\/news\.google\.com\/rss\/articles\/([A-Za-z0-9_-]+)/;
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
function parseGnSignature(html) {
  const sg = /data-n-a-sg="([^"]+)"/.exec(html)?.[1];
  const ts = /data-n-a-ts="(\d+)"/.exec(html)?.[1];
  return sg && ts ? { sg, ts } : null;
}
function gnBatchBody(id, ts, sg) {
  const inner = `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${ts},"${sg}"]`;
  return "f.req=" + encodeURIComponent(JSON.stringify([[["Fbv4je", inner, null, "generic"]]]));
}
// The publisher URL from a batchexecute answer, or null. Only an http(s) URL
// off Google's own hosts counts.
function parseGnBatch(text) {
  try {
    const chunk = String(text).split("\n\n")[1];
    const rows = JSON.parse(chunk);
    const row = rows.find((r) => Array.isArray(r) && r[0] === "wrb.fr" && r[1] === "Fbv4je");
    const url = JSON.parse(row[2])?.[1];
    return typeof url === "string" && /^https?:\/\//i.test(url) && !/^https?:\/\/([^/]+\.)?google\.[a-z.]+\//i.test(url) ? url : null;
  } catch {
    return null;
  }
}
// One item's publisher URL, or null. Retries a refusal (429, 5xx, a page
// without the signature, Google's "sorry" page) twice with backoff.
async function resolveGoogleLink(link, { fetchImpl = fetch, sleepImpl = defaultSleep, attempts = 3, baseMs = 5000 } = {}) {
  const id = GN_LINK_RE.exec(link)?.[1];
  if (!id) return null;
  for (let t = 1; t <= attempts; t++) {
    try {
      const page = await fetchImpl(`https://news.google.com/rss/articles/${id}?hl=en-US&gl=US&ceid=US:en`, { headers: { "User-Agent": BROWSER_UA }, redirect: "manual" });
      const sig = page.ok ? parseGnSignature(await page.text()) : null;
      if (sig) {
        const r = await fetchImpl("https://news.google.com/_/DotsSplashUi/data/batchexecute", {
          method: "POST",
          headers: { "User-Agent": BROWSER_UA, "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
          body: gnBatchBody(id, sig.ts, sig.sg),
        });
        const url = r.ok ? parseGnBatch(await r.text()) : null;
        if (url) return url;
      }
    } catch {
      // network error: retry
    }
    if (t < attempts) await sleepImpl(baseMs * 2 ** (t - 1));
  }
  return null;
}

// Write only when every query answered: a partial result silently drops the
// missing queries' stories. Returns { write, message }.
function feedGate(results) {
  const failed = results.map((r, i) => (r.ok ? null : `query ${i + 1} (${r.status})`)).filter(Boolean);
  if (!failed.length) return { write: true, message: "" };
  if (failed.length === results.length) return { write: false, message: "All news queries failed (upstream failure) — leaving existing KV untouched." };
  return { write: false, message: `${failed.length} of ${results.length} news queries failed after retries: ${failed.join(", ")} — leaving existing KV untouched so their stories aren't dropped.` };
}

async function main() {
  if (!TOKEN || !ACCOUNT) {
    console.error("Missing CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID");
    process.exit(1);
  }
  // Serial, staggered, with retries: Google News answers bursts (and some single
  // requests) with 429 "automated queries". A query that still fails after its
  // retries must NOT read as "no news": a run that lost a query would overwrite
  // the snapshot with only the other queries' stories (2026-11-16: 10 -> 5).
  // (A real quiet day still returns valid feeds with zero matching items, which
  // is allowed through below to prune to an honest empty.)
  const results = [];
  for (const [i, q] of QUERIES.entries()) {
    if (i) await defaultSleep(QUERY_GAP_MS);
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`;
    const r = await fetchFeed(url);
    console.log(`  query ${i + 1}/${QUERIES.length}: ${r.ok ? "ok" : "FAILED"} (${r.status}, ${r.tries} tr${r.tries === 1 ? "y" : "ies"})`);
    results.push(r);
  }
  const gate = feedGate(results);
  if (!gate.write) {
    console.error(gate.message);
    process.exit(1);
  }
  const xmls = results.map((r) => r.text);

  const now = Date.now();
  const minTs = now - MAX_AGE_DAYS * 86400000;

  // Pass 1 (static gates, feed order): relevance candidates, link, freshness,
  // regex stale-event check.
  const cands = [];
  for (const xml of xmls) {
    for (const it of parseRssItems(xml)) {
      const tier = areaCandidate(it.title, it.source);
      if (!tier) continue;
      if (!/^https?:\/\//i.test(it.link)) continue; // only real http(s) links reach KV
      const ts = Date.parse(it.pubDate) || 0;
      // Require a parseable, in-window date. Undated items (ts===0) fail the
      // freshness gate too, so a headline we can't date can't linger forever.
      if (!ts || ts < minTs) continue;
      if (stalePastEvent(it.title, ts, now)) continue; // announced event whose date has passed
      cands.push({ it, tier, ts });
    }
  }

  // Pass 2 (Workers AI, news-ai.mjs): veto non-stories among regex-accepted
  // items, rescue context-less Crosby / nearby-town headlines on a higher bar.
  // Runs BEFORE de-dup so a vetoed index page can't suppress a real story.
  // Any AI failure => no opinion => the regex result stands (rescues need AI).
  const aiOpts = { account: ACCOUNT, token: TOKEN };
  const verdicts = await judgeHeadlines(cands.map((c) => c.it.title), aiOpts);
  const tally = { wrongPlace: 0, incidentBar: 0, vetoed: 0, rescued: 0, rescueRejected: 0, noAi: 0, staleAi: 0 };
  const judged = cands.filter((c) => {
    const v = verdicts.get(c.it.title);
    c.crime = isCrime(headlineOf(c.it.title, c.it.source));
    const d = aiDecision(c.tier, v, { crime: c.crime });
    if (!v) tally.noAi++;
    if (d.why === "not-a-story") tally.vetoed++;
    else if (d.why === "wrong-place") tally.wrongPlace++;
    else if (d.why === "incident-bar") tally.incidentBar++;
    else if (d.why === "rescued") {
      c.rescued = true;
      tally.rescued++;
      if (process.env.DRY_RUN) console.error(`  [ai-rescue] ${c.it.title.slice(0, 90)}`);
    } else if (d.why === "rescue-bar") tally.rescueRejected++;
    if (!d.keep && process.env.DRY_RUN) console.error(`  [ai-drop:${d.why}] ${c.it.title.slice(0, 90)}`);
    return d.keep;
  });
  // Announced events that have passed, read by clairic (numeric dates, weekdays,
  // "next Tuesday"); only headlines with an event/scheduling cue are asked.
  const staleAi = await staleEventIndexes(
    judged.map((c) => ({ title: c.it.title, pubTs: c.ts })),
    now,
    hasEventCue,
    aiOpts
  );
  tally.staleAi = staleAi.size;
  const live = judged.filter((_, i) => !staleAi.has(i));

  // Pass 3: de-dup and shape (dedupeStories()).
  const out = dedupeStories(live.map(storyOf));
  console.log(
    `AI ${aiEnabled() ? "on" : "off (NEWS_AI=0)"}: ${tally.vetoed} vetoed as non-stories, ${tally.wrongPlace} wrong place, ${tally.incidentBar} nearby incidents under the bar, ${tally.rescued} rescued, ${tally.rescueRejected} rescue candidates rejected, ${tally.staleAi} stale events, ${tally.noAi} with no verdict.`
  );
  // Community before crime, then core-Crosby before nearby, then newest first.
  out.sort((a, b) => Number(a.crime) - Number(b.crime) || Number(a.near) - Number(b.near) || b.ts - a.ts);
  // Editorial blocklist: articles the site owner nuked via the /news admin
  // button (POST /api/news/delete) are stored by link in the `news_blocklist`
  // KV key. Drop them here so a manually-hidden article stays gone even though
  // Google's RSS keeps returning it. Read-only from the routine — the Worker
  // owns writes/pruning.
  const blocked = await loadBlocklist();
  const kept = blocked.size ? out.filter((i) => !blocked.has(i.link)) : out;
  // (Links are still Google's here. After resolution below, a block placed on
  // a publisher link is matched by the Worker; one placed earlier on a Google
  // link was matched here.)
  // Keep all community items, but cap incidents low so crime can't dominate the
  // page (this isn't a crime feed) or fill it with one event's many rewrites.
  const community = kept.filter((i) => !i.crime).slice(0, 20);
  // Incidents: at most one per crime "family" and capped at 2, so the page shows
  // a couple of DISTINCT events rather than one case's many reworded headlines.
  // `out` is already priority-sorted, so the first item per family wins.
  // (Tradeoff: two genuinely distinct incidents of the same family collapse to
  // one — intended, given the "lean community" goal.)
  const incidents = [];
  const seenFam = new Set();
  for (const i of kept) {
    if (!i.crime) continue;
    // One slot per (tier, family): a nearby-town incident no longer loses its
    // family to a Crosby one — it competes only with other nearby ones.
    const fam = `${i.near ? "near" : "core"}:${crimeFamily(i.title)}`;
    if (seenFam.has(fam)) continue;
    seenFam.add(fam);
    incidents.push(i);
    if (incidents.length >= MAX_INCIDENTS) break;
  }
  const chosen = [...community, ...incidents].map(({ _rescued, ...item }) => item);
  // Publisher links. An item already resolved in the stored snapshot reuses
  // its link, so each item costs Google two requests once, not every run.
  const known = await loadResolvedLinks();
  let resolved = 0, reused = 0, failedLinks = 0;
  for (const item of chosen) {
    if (!GN_LINK_RE.test(item.link)) continue;
    item.gnLink = item.link;
    const prior = known.get(item.gnLink);
    if (prior) { item.link = prior; reused++; continue; }
    const url = await resolveGoogleLink(item.gnLink);
    if (url) { item.link = url; resolved++; } else failedLinks++;
    await defaultSleep(QUERY_GAP_MS);
  }
  console.log(`Publisher links: ${resolved} resolved, ${reused} reused from the last snapshot, ${failedLinks} left as Google links.`);
  const payload = { updated: new Date().toISOString(), items: chosen, source: "google-news-routine" };

  // Shrink-guard: a partial upstream failure (some Google queries rate-limited,
  // the rest 503) can yield a near-empty result that would silently overwrite a
  // healthy snapshot. If the fresh result collapses to very few community items
  // while the stored snapshot is healthy (>=10), treat it as a blip and leave KV
  // untouched. A genuinely quiet week still updates freely; this only trips on a
  // clear collapse. Exit 0 (not a failure) so the routine doesn't flap.
  if (community.length < 5) {
    try {
      const existing = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/storage/kv/namespaces/${NS_ID}/values/${KV_KEY}`,
        { headers: { authorization: `Bearer ${TOKEN}` } }
      );
      if (existing.ok) {
        const prev = await existing.json().catch(() => null);
        const prevCommunity = Array.isArray(prev?.items) ? prev.items.filter((i) => !i.crime).length : 0;
        if (prevCommunity >= 10) {
          console.error(`Fresh result has only ${community.length} community items but stored snapshot has ${prevCommunity} — likely partial upstream failure; leaving KV untouched.`);
          process.exit(0);
        }
      }
    } catch (e) {
      console.error("Shrink-guard read failed (writing anyway):", e?.message);
    }
  }

  // DRY_RUN: inspect what the run would write without touching production KV
  // (handy for testing the filters against live Google News).
  if (process.env.DRY_RUN) {
    console.log(`[DRY_RUN] not writing to KV — payload that WOULD be written:`);
    console.log(JSON.stringify(payload, null, 2));
  } else {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/storage/kv/namespaces/${NS_ID}/values/${KV_KEY}`,
      { method: "PUT", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "text/plain" }, body: JSON.stringify(payload) }
    );
    const j = await res.json().catch(() => ({}));
    if (!j.success) {
      console.error("KV write failed:", res.status, JSON.stringify(j.errors || j));
      process.exit(1);
    }
  }
  const civicCount = payload.items.filter((i) => !i.crime).length;
  console.log(`${process.env.DRY_RUN ? "[DRY_RUN] " : "Wrote "}${payload.items.length} items to KV "${KV_KEY}" (${civicCount} community, ${payload.items.length - civicCount} incidents).`);
  payload.items.slice(0, 10).forEach((i) => console.log(`  ${i.crime ? "[crime]" : "[civic]"}${i.near ? "(near)" : "(core)"} ${i.title.slice(0, 64)}`));
}

// Run as a script (the routine invokes `node scripts/fetch-news.mjs`); skip when
// imported, so the pure helpers above can be unit-tested.
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main();

export { headlineOf, storyOf, dedupeStories, sameStory, sigOf, fetchFeed, feedGate, parseGnSignature, parseGnBatch, gnBatchBody, resolveGoogleLink, areaTier, areaCandidate, hasEventCue, isCrime, crimeFamily, parseEventDate, stalePastEvent, decodeEntities };
