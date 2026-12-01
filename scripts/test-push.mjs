// Web Push: the only public route that writes to KV, for tornado and
// flash-flood warnings. Pins three bounds the 2026-11-30 audit (SEC-4) found
// missing: which push hosts a subscription may name, what a subscription
// stores, and that the cron wakes every subscriber, not the first list() page.
// And two the 2026-12-01 audit (SEC-5) found missing: an endpoint is stored
// only once its push service accepts a wake-up, and the store has a cap,
// reported on /api/health.
//
// Run: node scripts/test-push.mjs

import { createHarness } from "./lib/harness.mjs";
import { pushEndpointAllowed, pushSevereAlerts, pushKeyFor, countPushSubscriptions, PUSH_PREFIX, PUSH_MAX_SUBSCRIPTIONS } from "../src/push.js";
import { healthReport, cronRunRecorder, recordCronRun } from "../src/api/health.js";
import { SW_SCRIPT } from "../src/assets/sw-script.js";
import { PUSH_CLIENT_SCRIPT } from "../src/assets/client-scripts.js";

const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const VAPID = { VAPID_PRIVATE_KEY: JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey)), VAPID_PUBLIC_KEY: "test" };
// Every push sent, and the status the push service answers with.
const sent = [];
let pushAnswer = 201;
// createHarness() disables the network; this lets push services through to
// the stub, after each harness is made.
const mockPush = () => {
  globalThis.fetch = async (u) => {
    const url = typeof u === "string" ? u : u.url;
    if (!/push\.apple\.com|fcm\.googleapis\.com|mozilla\.com|windows\.com/.test(url)) throw new Error(`network disabled in tests: ${url}`);
    sent.push(url);
    if (pushAnswer === "network") throw new TypeError("fetch failed");
    return new Response(null, { status: pushAnswer });
  };
};

const failures = [];
const eq = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${what}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); };

// --- the SSRF guard: real browser push services only --------------------------
for (const [url, want] of [
  ["https://fcm.googleapis.com/fcm/send/abc", true],
  ["https://web.push.apple.com/QGxx", true],
  ["https://updates.push.services.mozilla.com/wpush/v2/x", true],
  ["https://wns2-bl2p.notify.windows.com/w/?token=x", true],
  ["https://storage.googleapis.com/bucket/x", false],
  ["https://evil.googleapis.com/x", false],
  ["https://fcm.googleapis.com.example.com/x", false],
  ["http://fcm.googleapis.com/fcm/send/abc", false],
  [`https://fcm.googleapis.com/${"a".repeat(2100)}`, false],
  [42, false],
]) eq(pushEndpointAllowed(url), want, `pushEndpointAllowed(${String(url).slice(0, 60)})`);

// --- subscribe stores the endpoint and the time, nothing the client sent else --
{
  const h = await createHarness();
  Object.assign(h.env, VAPID);
  mockPush();
  const endpoint = "https://web.push.apple.com/QGtest";
  sent.length = 0;
  const r = await h.get("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint, keys: { p256dh: "x".repeat(5000), auth: "y" }, extra: "z".repeat(5000) }),
  });
  eq(r.status, 200, "subscribe accepts an Apple endpoint");
  const stored = JSON.parse(h.kv.store.get(await pushKeyFor(endpoint)));
  eq(Object.keys(stored).sort(), ["added", "endpoint"], "subscribe stores only endpoint and added");
  eq(stored.endpoint, endpoint, "the endpoint as sent");
  eq(sent, [endpoint], "subscribe sends one wake-up to the endpoint before storing it");
  const bad = await h.get("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: "https://storage.googleapis.com/x" }) });
  eq(bad.status, 400, "subscribe refuses a non-push Google host");
}

// --- subscribe stores an endpoint only once its push service accepts a wake-up ---
{
  const h = await createHarness();
  Object.assign(h.env, VAPID);
  mockPush();
  const subscribe = (endpoint) => h.get("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint }) });
  for (const [answer, status, error] of [[404, 400, "subscription_rejected"], [410, 400, "subscription_rejected"], [400, 400, "subscription_rejected"], [403, 400, "subscription_rejected"], [500, 502, "push_service_unavailable"], [429, 502, "push_service_unavailable"], ["network", 502, "push_service_unavailable"]]) {
    pushAnswer = answer;
    const endpoint = `https://fcm.googleapis.com/fcm/send/never-issued-${answer}`;
    const r = await subscribe(endpoint);
    eq([r.status, (await r.json()).error], [status, error], `push service answers ${answer}: subscribe answers ${status} ${error}`);
    eq(h.kv.store.has(await pushKeyFor(endpoint)), false, `push service answers ${answer}: nothing stored`);
  }
  pushAnswer = 202;
  const ok = await subscribe("https://fcm.googleapis.com/fcm/send/real");
  eq(ok.status, 200, "push service answers 202: stored");
  pushAnswer = 201;
}

// --- the store has a cap; a known endpoint may always re-subscribe ---
{
  eq(PUSH_MAX_SUBSCRIPTIONS, 800, "the cap is 800 subscriptions");
  const h = await createHarness();
  Object.assign(h.env, VAPID);
  mockPush();
  const first = "https://web.push.apple.com/sub0";
  for (let i = 0; i < 800; i++) h.kv.store.set(await pushKeyFor(`https://web.push.apple.com/sub${i}`), JSON.stringify({ endpoint: `https://web.push.apple.com/sub${i}`, added: "2026-12-01T00:00:00.000Z" }));
  eq(await countPushSubscriptions(h.kv), 800, "800 stored subscriptions are counted");
  sent.length = 0;
  const subscribe = (endpoint) => h.get("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint }) });
  const full = await subscribe("https://web.push.apple.com/one-too-many");
  eq([full.status, (await full.json()).error], [503, "subscriptions_full"], "a new endpoint past the cap is refused");
  eq(sent, [], "a refused new endpoint is sent no wake-up");
  eq(h.kv.store.has(await pushKeyFor("https://web.push.apple.com/one-too-many")), false, "a refused new endpoint is not stored");
  eq((await subscribe(first)).status, 200, "a stored endpoint may re-subscribe at the cap");
  h.kv.store.delete(await pushKeyFor("https://web.push.apple.com/sub799"));
  eq((await subscribe("https://web.push.apple.com/one-too-many")).status, 200, "a new endpoint under the cap is stored");

  // The cron counts them once a tick; /api/health reports the count and the cap.
  const run = cronRunRecorder();
  run.pushCount(await countPushSubscriptions(h.kv));
  await recordCronRun(h.env, run);
  const { body } = await healthReport(h.env);
  eq([body.push?.subscriptions, body.push?.max], [800, 800], "/api/health reports the stored count and the cap");
}

// --- the cron wakes every subscriber, across list() pages -------------------
{
  const store = new Map();
  const endpoints = Array.from({ length: 5 }, (_, i) => `https://web.push.apple.com/sub${i}`);
  for (const e of endpoints) store.set(await pushKeyFor(e), JSON.stringify({ endpoint: e, added: "2026-11-30T00:00:00.000Z" }));
  // A stored entry that names a host the guard now refuses is dropped, never posted to.
  store.set(`${PUSH_PREFIX}legacy`, JSON.stringify({ endpoint: "https://storage.googleapis.com/x", added: "2026-01-01T00:00:00.000Z" }));
  const WEATHER = {
    async get(k, type) { const v = store.get(k); return v == null ? null : type === "json" ? JSON.parse(v) : v; },
    async put(k, v) { store.set(k, String(v)); },
    async delete(k) { store.delete(k); },
    // Two keys a page, like a real namespace past 1,000.
    async list({ prefix = "", cursor } = {}) {
      const all = [...store.keys()].filter((k) => k.startsWith(prefix)).sort();
      const from = cursor ? Number(cursor) : 0;
      const keys = all.slice(from, from + 2).map((name) => ({ name }));
      const done = from + 2 >= all.length;
      return { keys, list_complete: done, cursor: done ? undefined : String(from + 2) };
    },
  };
  const env = { WEATHER, ...VAPID };
  mockPush();
  sent.length = 0;
  await pushSevereAlerts(env, [{ id: "urn:test:1", event: "Tornado Warning" }]);
  eq(sent.sort(), [...endpoints].sort(), "every subscriber is woken once, across list pages");
  eq(store.has(`${PUSH_PREFIX}legacy`), false, "a stored entry on a refused host is dropped");
}

// --- the service worker's answer to a wake-up, run from the real /sw.js text ---
// With no severe warning in effect (the wake-up that checks a new
// subscription) it says alerts are on, never that a warning may be active.
{
  const notify = async (weather) => {
    const listeners = {};
    const shown = [];
    const self = {
      addEventListener: (type, fn) => { listeners[type] = fn; },
      registration: { showNotification: async (title, opts) => { shown.push([title, opts.body]); } },
      clients: {},
      skipWaiting: async () => {},
    };
    const swFetch = async () => (weather === "offline" ? Promise.reject(new TypeError("offline")) : new Response(JSON.stringify(weather)));
    new Function("self", "fetch", "caches", SW_SCRIPT)(self, swFetch, {});
    let wait;
    listeners.push({ waitUntil: (p) => { wait = p; } });
    await wait;
    return shown;
  };
  eq(await notify({ alerts: [] }), [["Crosby, TX weather alerts are on", "No tornado, flash flood or hurricane warning is in effect for Crosby right now. This device will be notified when one is issued."]], "no severe warning in effect: the confirmation, not a false alarm");
  eq(await notify({ alerts: [{ id: "a", event: "Heat Advisory", headline: "Heat Advisory issued" }] }), [["Crosby, TX weather alerts are on", "No tornado, flash flood or hurricane warning is in effect for Crosby right now. This device will be notified when one is issued."]], "an advisory is not a severe warning");
  eq((await notify({ alerts: [{ id: "t", event: "Tornado Warning", headline: "Tornado Warning issued for Crosby" }] }))[0][1], "Tornado Warning issued for Crosby", "a severe warning shows its headline");
  eq(await notify("offline"), [["Crosby, TX weather alert", "A severe weather alert may be active. Tap for details."]], "the fetch fails: a warning may be active");
}

// --- the opt-in button, run from the real inline script ---
// When the site refuses a subscription, the browser's own copy is dropped too,
// so a later visit cannot read it as alerts being on.
{
  const optIn = async (answer) => {
    const node = () => ({ textContent: "", hidden: false, dataset: {}, setAttribute() {}, addEventListener(type, fn) { this.on = fn; } });
    const desc = node(), btn = node(), status = node();
    const el = { dataset: { on: "ON", off: "OFF", sub: "Turn on", unsub: "Turn off", error: "ERROR", blocked: "BLOCKED" }, hidden: true, querySelector: (q) => ({ ".push-desc": desc, ".push-btn": btn, ".push-status": status })[q] };
    const document = { getElementById: (id) => (id === "push-optin" ? el : null) };
    let unsubscribed = 0;
    let stored = null;
    const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/x", unsubscribe: async () => { unsubscribed++; stored = null; return true; }, toJSON() { return { endpoint: this.endpoint }; } };
    const reg = { pushManager: { getSubscription: async () => stored, subscribe: async () => { stored = sub; return sub; } } };
    const navigator = { serviceWorker: { register: async () => {}, ready: Promise.resolve(reg) }, userAgent: "test" };
    const window = { PushManager: {}, Notification: {} };
    const Notification = { requestPermission: async () => "granted" };
    const fetch = async (u) => {
      if (u === "/api/push/vapid-key") return new Response(JSON.stringify({ key: "AAAA" }));
      if (answer === "network") throw new TypeError("offline");
      return new Response(JSON.stringify({}), { status: answer });
    };
    new Function("document", "navigator", "window", "Notification", "fetch", "atob", PUSH_CLIENT_SCRIPT)(document, navigator, window, Notification, fetch, atob);
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
    await btn.on();
    return { unsubscribed, browserCopy: stored != null, desc: desc.textContent, status: status.textContent };
  };
  eq(await optIn(200), { unsubscribed: 0, browserCopy: true, desc: "ON", status: "" }, "stored: the button says alerts are on");
  for (const answer of [502, 503, 400, "network"]) {
    eq(await optIn(answer), { unsubscribed: 1, browserCopy: false, desc: "OFF", status: "ERROR" }, `refused (${answer}): the browser's subscription is dropped and the error shown`);
  }
}

if (failures.length) {
  console.error(`Push checks failed (${failures.length}):\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log("Push OK: push-service hosts only, stored only after a wake-up is accepted, capped at 800 and counted on /api/health, endpoint and date stored, every subscriber woken across list pages.");
