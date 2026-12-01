# Cloudflare zone — intent, not inventory

**This is deliberately not a settings dump, and deliberately does not record the
zone's current security posture.** Live state is queryable with the API token in
seconds, so copying it here would only create a second source of truth that rots
— and this repo is public, so a tidy summary of which protections are or aren't
active is free reconnaissance. Individually those facts are discoverable in one
request; aggregated into a list they are a gift, and the site has a secret-guarded
admin surface (`/api/news/delete`, `/api/news/restore`).

So this file records only what the API *cannot* tell you: which things look like
cruft but are load-bearing, and which changes would break documented behaviour.
Consequences, not configuration. Check current state with the token.

## `_acme-challenge`: never hand-add a token from a DCV email, and don't delete what's there

The certificate packs on this zone use `validation_method: txt`, so DCV proof
lives at `_acme-challenge.crosbynews.com`. **Cloudflare places those tokens
itself.** The zone is a full setup (`/zones/{id}` → `"type": "full"`), and
Cloudflare's DCV flow documentation says it "either places the tokens on your
behalf (Full DNS setup, Delegated DCV), or makes the tokens available for you to
place them" — this zone is the first case. The live tokens therefore **resolve
without appearing in the DNS record list at all**, so the record list is not
where you look to see whether DCV proof is published.

Two consequences, both counter-intuitive:

- **A Cloudflare DCV-failure email asks for records this zone does not need.**
  Its "Create a DNS record …" lines are written for zones whose authoritative DNS
  is elsewhere. Here the tokens it quotes are already published — and rotate
  fast, because the same documentation notes tokens "will change upon
  verification failures" (measured 2026-09-11: the emailed pair was superseded
  within four minutes). Pasting one in leaves a record that matches no live ACME
  order, forever. Check what is actually published instead:

  ```bash
  curl -sS 'https://dns.google/resolve?name=_acme-challenge.crosbynews.com&type=TXT'
  ```

- **The two records that *are* in the list (created 2026-07-28) are leftovers
  from that mistake, and still should not be deleted.** They post-date the
  advanced pack's issuance by two and a half minutes, match no current order, and
  do nothing. Removing them gains nothing either, and every live order's tokens
  are placed and withdrawn by Cloudflare around them. Leave them; just don't add
  a third.

Diagnose a DCV failure from the pack, never from the email — the email says what
to create, the API says what actually went wrong:

```
GET /zones/{zone_id}/ssl/certificate_packs?status=all          → status, validation_method
GET /zones/{zone_id}/ssl/certificate_packs/{cert_pack_uuid}    → validation_errors
```

A `validation_errors` message naming "secondary validation" is the CA querying
from multiple geographic vantage points, not a missing record; Cloudflare retries
on its own backoff schedule.

**Re-read the pack before changing anything, because the email is already stale.**
A DCV-failure email describes one failed attempt, not a standing condition. On
2026-09-11 the pack the email named went `active` on its own eight minutes after
it was last seen failing, and a CA change was nonetheless proposed and applied
two and a half hours later on the stale picture. If the pack reads `active`, there
is nothing to fix.

**A burst of several emails is the retry schedule, not an escalating problem.**
Cloudflare's validation backoff spaces the first ten attempts about a minute
apart before stretching toward a four-hour cap, and its docs state that "in
automatic processes, most validations complete within the first five minutes."
The **advanced** pack carries two certificates, RSA and ECDSA, so a single failed
attempt on it emails twice. Measured 2026-09-25, when the advanced pack's renewal
fired: four emails across two minutes, then `active` four minutes after the first
attempt, with `validation_errors` never populating. Renewal tokens are generated
30 days before expiry, so expect this once a quarter per pack.

**The Worker owns `/.well-known/acme-challenge/*`, which is a trap for any future
HTTP-validated certificate.** Cloudflare's DCV troubleshooting page warns that a
Workers route covering that path can intercept the CA's request. Ours does: the
apex answers 404 there with the Worker's own CSP header, so the Worker replied,
not the edge. **It is inert today** and all three conditions must hold for it to
stay that way — verified 2026-09-25:

| condition | current state |
|---|---|
| every pack's `validation_method` | `txt` |
| every pack's hostnames | include `*.crosbynews.com` |
| HTTP fallback requires | no wildcard, and a partial setup |

Wildcards alone close every path to HTTP validation, since HTTP DCV cannot cover
them. But order a **non-wildcard** certificate for a named subdomain, or switch a
pack to HTTP, and the Worker will swallow the token with no obvious cause. If that
ever happens, `routeRequest()` needs a passthrough for that prefix before the
order is placed, not after it fails.

**Changing the Universal SSL CA re-issues the certificate.** `PATCH
/zones/{zone_id}/ssl/universal/settings` with a different
`certificate_authority` retires the existing universal pack and orders a new one,
which then has to validate from scratch; it does not retune the pack in place. So
it is not a free knob to try, and flipping it back does not restore what was
there — it orders a third certificate. The zone's universal CA is Google Trust
Services as of 2026-09-11, matching the advanced pack that actually serves
traffic.

Worked examples: `docs/investigations/2026-09-11-dcv-failure-universal-le-pack.md`
for the mechanism and everything ruled out,
`docs/investigations/2026-09-11-dcv-resolution-and-ca-switch.md` for how it
ended and what the CA switch cost.

## Changes that would break documented behaviour

Do not make these, and re-read this list before "improving" the zone's security
settings — each would take out something the site publicly offers.

- **Bot fight mode** challenges non-browser traffic. That is the public JSON API,
  the MCP endpoint, both RSS feeds, and agent-skills discovery — the entire
  agent-facing surface this site exists to provide. Its `JS Detections`
  sub-setting can read as "On" in the dashboard while Bot fight mode itself is
  not active; that combination injects nothing. Verify by diffing a page fetched
  with a browser UA against the same page fetched with `curl` — they must be
  byte-identical, with no `cdn-cgi/challenge-platform` script.
- **AI Labyrinth** works by injecting AI-generated nofollow links into pages.
  This site publishes public-safety data and pins the SHA-256 of its own inline
  scripts in the CSP. Edge-injected content is precisely what it must never have.
- **Hotlink Protection** breaks `/badge.svg`, which `llms.txt` and `/developers`
  advertise as a *hotlinkable* live badge.
- **Cloudflare's "Manage your robots.txt"**, set to anything other than disabled.
  `robotsTxt()` (`src/discovery.js`) deliberately omits a Content-Signal line and
  is the only intended source. Never select *Instruct AI bots to not scrape
  content*: this site's robots.txt explicitly **allows** GPTBot, ClaudeBot,
  PerplexityBot, CCBot and Google-Extended, and the MCP server exists to be
  consumed by agents.

Regression check for the last one — these must agree:

```bash
diff <(node -e 'import("./src/discovery.js").then(m=>process.stdout.write(m.robotsTxt()))') \
     <(curl -s https://crosbynews.com/robots.txt)
```

## Edge features can rewrite a response after the Worker returns it

**Nothing in this repo can see an edge-injected change.** That is not
hypothetical: Cloudflare Web Analytics injected a tracker into every page for
months while `/privacy` claimed there were no third-party analytics scripts (see
`docs/ops/analytics.md`).

The trap that hid it: **Cloudflare only injects for browser-looking requests, so a
default-UA `curl` sees nothing.** Any check for edge injection must send a real
browser User-Agent *and* an HTML `Accept` header:

```bash
curl -s -A "Mozilla/5.0 (iPhone; …) Safari/604.1" -H 'Accept: text/html' \
  https://crosbynews.com/ | grep -c cloudflareinsights
```

Several Cloudflare features rewrite HTML bodies or add headers by design — email
obfuscation, HTTPS rewrites, JS-library replacement, script monitoring. Audit
them by *bytes*, never by reading the toggles. Email obfuscation in particular
would corrupt the `"email"` field in the homepage JSON-LD, so re-check it if
structured data ever looks wrong.

### Off since 2026-11-30: three rewriters, Speed Brain and Network Error Logging

The 2026-11-30 audit (`docs/audit/2026-11-30-full-site-audit.md`, SEC-1, SEC-2,
DOC-2) found five zone settings on at Cloudflare's defaults, never chosen. All
five were turned off on 2026-11-30 with `PATCH /zones/{zone}/settings/<id>`
and the zone token (`CLOUDFLARE_ZONE_API_TOKEN` can edit settings):

| Setting (`id`) | What it did here | Why off |
|---|---|---|
| `email_obfuscation` | Nothing visible: the bytes were identical for a browser and the bot | A standing permission to rewrite the HTML and inject a script the CSP hashes do not cover |
| `automatic_https_rewrites` | Nothing: every link is already `https` | Same: an HTML rewriter with nothing to do |
| `replace_insecure_js` | Nothing: the site loads no third-party JavaScript | Same |
| `speed_brain` | Added `speculation-rules: "/cdn-cgi/speculation"` to every response. Chromium then prefetched a pressed link, and Cloudflare refused every prefetch itself (`503`, `cf-speculation-refused: prefetch refused: disabled for worker requests`) because every page is a Worker request. The Worker never saw those requests, so page counts were never inflated. | A header and a refused request per link press, for no speed benefit |
| `nel` | Added `nel` and `report-to` headers: browsers kept a policy for 7 days and reported failed requests (URL, referrer, method, status, timing) to `a.nel.cloudflare.com` | `/privacy` says Cloudflare's request logs are not something this site adds to the browser; NEL was exactly that |

Until 2026-11-30 this file said Speed Brain made browsers prefetch pages and
that the origin would see GETs nobody opened. That was wrong, as the table
says.

Check all five, and that none of their headers is served:

```bash
for s in nel email_obfuscation automatic_https_rewrites replace_insecure_js speed_brain; do
  curl -s -H "Authorization: Bearer $CLOUDFLARE_ZONE_API_TOKEN" \
    "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/settings/$s" | jq -c '.result | {id, value}'; done
curl -s -A "$UA" -D - -o /dev/null https://crosbynews.com/ | grep -i -E '^(nel|report-to|speculation-rules):'   # expect nothing
```

Turning any of them back on changes what a browser receives, so `/privacy`
and this table change with it.

## HSTS is on; the preload list is deliberately not

`max-age=63072000` with `includeSubDomains`, set at the zone edge *and* by the
Worker (`src/index.js`); Cloudflare de-dupes to a single header.

**The zone's copy wins. The Worker's `strict-transport-security` line is
overwritten at the edge and never reaches a browser.**

Measured 2026-08-19, after deploying a Worker header carrying `preload` while the
zone setting had preload off. Across 18 samples of `/`, plus `/alerts`, plus the
`www` → apex 301, the live header was `max-age=63072000; includeSubDomains` every
time — the zone's value, never the Worker's. Re-confirmed 2026-11-09, still with
the Worker sending `preload`: repeated samples of `/`, the `www` 301 and the
zone's non-Worker subdomains all carried the zone's value.

```bash
curl -sI https://crosbynews.com/ | grep -i strict-transport
```

So **editing the HSTS string in `src/index.js` does nothing while the zone setting
is enabled.** Keep the line, matching the zone's value: it is the fallback if zone
HSTS is ever switched off. Change HSTS at the zone.

### Not on the preload list, by decision (2026-11-09)

The site meets every hstspreload.org requirement except the `preload` directive
itself: `https://hstspreload.org/api/v2/preloadable?domain=crosbynews.com`
returns only `header.preloadable.preload.missing`. It is still **not submitted**,
the zone's Preload switch stays off, and the Worker's fallback header carries no
`preload` either. Reasons:

- **The list's maintainers advise against it.** hstspreload.org, read
  2026-11-09: *"Many browsers (Chrome, Safari) will automatically upgrade all HTTP
  navigations to HTTPS, regardless of the domain's HSTS policy. HSTS preloading
  only provides value when these upgrades fail in the presence of an active
  attacker. The benefits provided by HSTS preloading are minimal compared to the
  benefits provided by HSTS. While HSTS is recommended, HSTS preloading is not
  recommended."*
- **What it would add here is small.** The site sets no cookies and has no
  sessions. The header already protects every browser that has loaded the site
  once — and every subdomain, through `includeSubDomains` — for two years. What
  is left is a browser's first visit, under an on-path attacker who blocks HTTPS
  so that the browser's automatic upgrade falls back to plain HTTP.
- **What it would cost is permanent in practice.** Acceptance commits every
  present and future name under `crosbynews.com` — nested ones
  (`*.*.crosbynews.com`) and internal-only ones included — to a valid HTTPS
  certificate in every browser that ships the list, with no click-through on a
  certificate error. The zone's certificates cover the apex and one wildcard
  level only, and the zone already serves subdomains that are not this Worker, so
  the namespace is in use beyond this site. Removal "takes months for a change to
  reach users with a Chrome update", and the maintainers "cannot make guarantees
  about other browsers".

Revisit if the site gains cookies, logins, or anything a visitor sends beyond
public reads, or if the maintainers' guidance changes. **Turning on the zone
Preload switch or submitting is an owner decision, not a session's.** If it is
ever made: switch Preload on at the zone (the Worker line then matters only as
the fallback), sample the live header until every colo serves `preload`, confirm
the preloadable API returns no errors, then submit through the form.

Things about `preload` that are easy to get wrong:

- **It is a standing request for inclusion, not an inert marker.**
  hstspreload.org: *"If a site sends the preload directive in an HSTS header, it
  is considered to be requesting inclusion in the preload list and may be
  submitted via the form on this site."* The page treats the header itself as the
  site's consent and describes no other ownership check. That is why the Worker's
  fallback header no longer carries it — it would have started authorising
  submission the day zone HSTS was switched off.
- **Dropping it later is not removal.** Removing the directive only makes a
  listed domain "immediately eligible for the removal form"; the months-long
  release cycle still follows. A listed domain must also keep meeting the
  requirements, and the maintainers say sites "may be removed automatically in
  the future for failing to keep up the requirements".
- **Cloudflare does not submit the domain for you.** The list is maintained by
  the Chromium project at hstspreload.org and other major browsers base theirs on
  it; submission there is a separate manual step. Cloudflare's Preload switch
  only adds the word to the header.

Also note the zone's HSTS dialog offers a **max-age dropdown that can be blank**
(`Select…`) while the zone already serves a longer value. Saving that form without
explicitly choosing a duration risks lowering `max-age`, which would weaken the
header for every returning visitor (and fall below the one-year preload minimum,
if the decision above ever changes).

## CAA — do not narrow it, and do not "clean up" the extra entries

CAA records restrict which certificate authorities may issue for the domain. Added
2026-08-19; before that any publicly-trusted CA could issue.

**Two CAs are load-bearing and must always be permitted**: `pki.goog` (Google
Trust Services — the advanced pack and the backup) and `letsencrypt.org` (the
universal pack). Removing either breaks renewal.

**`issuewild` entries are mandatory**, not optional garnish: the zone's
certificate covers `*.crosbynews.com`, and a CAA set with only `issue` blocks
wildcard issuance.

**Cloudflare silently adds more CAs than you write.** Nine records were created by
hand; **thirteen** publish. Cloudflare backfilled `comodoca.com` and
`digicert.com` on its own — these do not appear in the dashboard and are visible
only over DNS. They are correct. Do not delete them as cruft; they exist so a
Cloudflare CA rotation does not break issuance. The backfill is **confirmed by
the DNS answer itself**, re-measured 2026-09-11: thirteen records publish, both
backfilled CAs among them. Rely on that measurement, not on an inference from the
zone's entitlements — Cloudflare documents the backfill as not applying to
Advanced Certificate Manager, and this zone's entitlement state is genuinely
ambiguous: an **advanced** certificate pack is active, while `/zones/{id}` reads
Free, `/zones/{id}/subscription` returns "no active core subscription", and the
account's subscription list names `teams_free`, `workers_paid` and `r2_paid`
(Workers Paid added 2026-09-20) with no ACM entry. So re-check the published set over DNS after any CAA edit rather than
reasoning from whether ACM is in force.

**Never follow the common scanner advice** to "restrict the issue tag to your
actual certificate provider." Cloudflare rotates among several partner CAs, and
its own documentation says the list "is not exhaustive, and other CAs might be
added or removed for operational reasons." Narrowing to the CA currently issuing
is the exact change that kills renewal weeks later.

Verify over DNS, never from the dashboard, and confirm both load-bearing CAs
survive any edit:

```bash
curl -s 'https://dns.google/resolve?name=crosbynews.com&type=CAA' \
  | python3 -c "import json,sys; [print(a['data']) for a in json.load(sys.stdin).get('Answer',[])]"
```

The `iodef` entry points at `security@crosbynews.com` — already published in
`/.well-known/security.txt`, so it adds no new address to public DNS, and
delivery to the owner's mailbox was verified before it was set. A conforming CA
reports blocked issuance attempts there, which is the warning that a CAA edit has
broken renewal *before* the certificate expires.

## Certificate Transparency Monitoring

Emails whenever any CA issues a certificate for the domain — the only signal that
would surface a mis-issued or attacker-obtained certificate. Routine renewal
notices a few times a quarter are expected and are not alerts.

## SOA: two DNS-scanner warnings that are not findings

mxtoolbox's `dns:crosbynews.com` check reports two SOA warnings. **Both are
convention checks against values Cloudflare owns, and neither is actionable.**
Don't spend a session on them. The record, identical from all three authoritative
IPs sampled and from Google Public DNS (2026-09-11):

```
pam.ns.cloudflare.com. dns.cloudflare.com. 2414588674 10000 2400 604800 1800
```

- **"SOA Serial Number Format is Invalid — Serial year was 2414."** It is not
  invalid. RFC 1035 §3.3.13 defines SERIAL as "The unsigned 32 bit version number
  of the original copy of the zone", with no format requirement; 2414588674 fits
  in 32 bits. The `YYYYMMDDnn` layout the scanner tests against is RFC 1912
  §2.2's "recommended syntax", not a rule. The tool parsed a counter as a date.
- **"SOA Expire Value out of recommended range — 604800."** RFC 1035 defines
  EXPIRE as "the upper limit on the time interval that can elapse before the zone
  is no longer authoritative", which is the clock a **secondary** runs when it has
  lost its primary. Both nameservers here are Cloudflare anycast, not a
  primary/secondary pair exchanging zone transfers, so nothing counts it down.
  RFC 1912's two-to-four-week suggestion addresses the classic arrangement.

**And neither field is editable.** `GET /zones/{zone_id}/dns_records` returns 25
records — CAA, TXT, CNAME, MX, SVCB, AAAA — with **no SOA and no NS**: Cloudflare
manages both at the platform level. So there is no knob to turn even if the
warnings were real.

### Why the other three timers pass, which is the tell

The obvious objection is that the same scanner calls refresh, retry and minimum
TTL fine. It grades them on **two different yardsticks**, and each result's
wording says which: "out of recommended range" is measured against RFC 1912,
"within allowed values" is not.

| field | measured | RFC 1912 §2.2 | scanner |
|---|---|---|---|
| refresh | 10000 (2h47m) | "20 mins to 2 hours" or "2-12 hours" | OK |
| retry | 2400 (40m) | "typically some fraction of the refresh interval" | OK |
| expire | 604800 (7d) | "2-4 weeks are suggested values" | warning |
| minimum | 1800 (30m) | "1-5 days are typical values", 3+ once stable | OK |

Expire misses its suggestion by 2× and is flagged; **minimum misses the same
document by 48×** against its one-day figure, and RFC 1912 calls minimum "by far
the most important timer" of the four. The split tracks the scanner's encoded
thresholds, not the zone. Note too that RFC 1912's only *requirement* about
expire — it "must be greater than the minimum and retry intervals" — is satisfied
(604800 > 2400 > 1800); only the suggested range is missed.

**Minimum cannot be graded against RFC 1912, because that field was redefined.**
RFC 2308 §4 (1998): "The SOA minimum field has been overloaded in the past to
have three different meanings... Despite being the original defined meaning, the
first of these, the minimum TTL value of all RRs in a zone, has never in practice
been used and is hereby deprecated." §3 gives its current job — the TTL of a
negative (NXDOMAIN/NODATA) answer, which "indicates how long a resolver may cache
the negative answer." 1800 is ordinary negative-cache practice; the "1-5 days"
figure describes a meaning retired two years after RFC 1912 shipped. That
twenty-eight-year gap, not the zone, is what these warnings measure.

One incidental confirmation from the same measurements: the serial was
byte-identical across five hours spanning several DCV token placements and
withdrawals. **Auto-placed DCV tokens do not bump the zone serial**, which is
further evidence they are not zone records — consistent with the
`_acme-challenge` section above.

## Rate limiting: one rule on `/mcp` and Web Push subscribe, with an Anthropic skip

Created 2026-11-18 through `CLOUDFLARE_ZONE_API_TOKEN` (Free plan). Two zone
rules, both API-managed (no Worker code):

| Phase | Rule |
|---|---|
| `http_ratelimit` | `http.request.uri.path in {"/mcp" "/api/push/subscribe"}` → block, 100 requests per 10 s, characteristics `ip.src` + `cf.colo.id`, 10 s timeout, custom 429 JSON-RPC body (`-32000`) |
| `http_request_firewall_custom` | `ip.src in {160.79.104.0/21}` → skip phase `http_ratelimit` |

- **Why the skip is a separate rule.** The Free plan refuses `ip.src` inside a
  rate-limit expression ("Advanced Rate Limiting plan required") but allows it
  in a custom rule. The Claude connector egresses from `160.79.104.0/21`
  (`docs/ops/anthropic-directory.md`); a challenge or limit there breaks it.
- **Free-plan limits.** One rate-limit rule, period fixed at 10 s, so 100 per
  10 s is the "pretty high" setting; the per-IP rate is 600 a minute.
- **Testing from a session.** A cloud session's own egress IP is inside the
  skipped range, so a burst from it never trips the limit. To test, set the
  skip rule `enabled: false`, lower `requests_per_period` (a 5-per-10 s
  threshold blocked 6 of 60 requests), then restore both with `PUT`
  `/zones/{id}/rulesets/phases/{phase}/entrypoint`. Counting is approximate,
  not instant.
- **`/api/push/subscribe` shares the rule** (2026-11-30, audit SEC-4). It is
  the only public route that writes to KV; the Free plan allows one
  rate-limit rule, so the path was added to its expression rather than given
  a rule of its own. A blocked subscribe gets the same 429 with a JSON-RPC
  body, which the push client treats as any other failure. At the MCP
  threshold the rule does not bound the store, so the Worker does: it stores
  an endpoint only once its push service accepts a wake-up, and refuses new
  ones past 800 (2026-12-01 audit, SEC-5;
  `docs/endpoints/api/push/subscribe.md`).
- The data API (`/api/weather` and the rest) and the pages have no limit;
  `llms.txt` and the developer page say so.
