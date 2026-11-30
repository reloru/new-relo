// Web Push: the only public route that writes to KV, for tornado and
// flash-flood warnings. Pins three bounds the 2026-11-30 audit (SEC-4) found
// missing: which push hosts a subscription may name, what a subscription
// stores, and that the cron wakes every subscriber, not the first list() page.
//
// Run: node scripts/test-push.mjs

import { createHarness } from "./lib/harness.mjs";
import { pushEndpointAllowed, pushSevereAlerts, pushKeyFor, PUSH_PREFIX } from "../src/push.js";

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
  h.env.VAPID_PRIVATE_KEY = "{}";
  const endpoint = "https://web.push.apple.com/QGtest";
  const r = await h.get("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint, keys: { p256dh: "x".repeat(5000), auth: "y" }, extra: "z".repeat(5000) }),
  });
  eq(r.status, 200, "subscribe accepts an Apple endpoint");
  const stored = JSON.parse(h.kv.store.get(await pushKeyFor(endpoint)));
  eq(Object.keys(stored).sort(), ["added", "endpoint"], "subscribe stores only endpoint and added");
  eq(stored.endpoint, endpoint, "the endpoint as sent");
  const bad = await h.get("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: "https://storage.googleapis.com/x" }) });
  eq(bad.status, 400, "subscribe refuses a non-push Google host");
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
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const env = { WEATHER, VAPID_PRIVATE_KEY: JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey)), VAPID_PUBLIC_KEY: "test" };
  const sent = [];
  globalThis.fetch = async (u) => { sent.push(typeof u === "string" ? u : u.url); return new Response(null, { status: 201 }); };
  await pushSevereAlerts(env, [{ id: "urn:test:1", event: "Tornado Warning" }]);
  eq(sent.sort(), [...endpoints].sort(), "every subscriber is woken once, across list pages");
  eq(store.has(`${PUSH_PREFIX}legacy`), false, "a stored entry on a refused host is dropped");
}

if (failures.length) {
  console.error(`Push checks failed (${failures.length}):\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log("Push OK: push-service hosts only, endpoint and date stored, every subscriber woken across list pages.");
