# Full site audit — 2026-11-30

A deep, read-only audit of crosbynews.com and this repository: the live Worker
in both languages, every endpoint, the MCP server, the feeds against their
upstreams, the KV cache and the D1 record, the browser rendering on phone and
desktop, accessibility, search signals, the Cloudflare zone, DNS and TLS, CI,
the docs, and a targeted code review.

Started Monday 2026-11-30 07:48 UTC (01:48 CST). Branch
`claude-code/elegant-turing-gysfpb`, from `main` at `b4f442d` (#333).

## Rules of engagement

The owner asked for an audit with no changes; the fixes happen in a later
session working from this file. So:

- Nothing was changed: no code, no deploy, no canary route, no KV or D1 write,
  no GitHub issue, comment or PR. This file is the only addition, committed to
  the session branch and not merged, because any push to `main` redeploys the
  Worker (`deploy.yml` has no path filter).
- Every live request sent the bot User-Agent from `CLAUDE.md`
  (`CrosbyNewsVerifyBot/1.0`), so the D1 page counts and the MCP usage counters
  file the audit as automated traffic. MCP calls also named the client
  `crosbynews-verify`, the `/verify-site` convention. The exceptions are the
  browser-User-Agent requests `CLAUDE.md` prescribes for auditing the edge,
  listed where they were made.
- Not run, because they write: `scripts/fetch-news.mjs` (except `DRY_RUN=1`),
  `dmarc.mjs`, `dns-aid.mjs`, `seed-burnban-periods.mjs`, `backfill-*.mjs`;
  `POST /api/push/*` and `POST /api/news/delete|restore`.
- D1 was read with `SELECT` only; KV with `list` and `get --remote`; the
  Cloudflare API with `GET` only.
- The repository is public, so a security finding names the location and the
  fix, not a working exploit.

## How to use this file

Each finding has an ID, a severity, the evidence as observed (command, output,
time), the code location, a suggested fix, the test that should pin it, and
the docs or rule file the fix must overwrite. "Proposed PR batches" groups them
under the repo's rule of one change per PR (non-critical findings at most two
to a PR).

Severity:

- **High**: the site publishes something false or unsafe, or a security hole.
- **Medium**: a real defect a visitor, agent or crawler meets, or a gap that
  hides one.
- **Low**: polish, drift, hygiene.

## Summary

_Filled in at the end._

## Findings

_Filled in phase by phase; see the process log for the order._

## Proposed PR batches

_Filled in at the end._

## Checked and clean

## Not checked, and why

## Settled decisions, not re-raised

These came up and were already decided; they are not findings here.

- HSTS `preload`: declined 2026-11-09 (`docs/audit/2026-11-09-hsts-preload.md`).
- CSP `'unsafe-inline'` beside the script hashes: a deliberate fallback
  (`docs/audit/2026-11-10-external-audit.md`).
- Apple touch icon as a data URI; the 512×512 `og:image`.
- SPF `~all` rather than `-all`: left to the owner, DMARC is `p=reject`.
- Workers Logs off (`wrangler.jsonc`, owner decision 2026-10-07).
- IndexNow removed 2026-11-13 (`.claude/rules/content.md`).
- No `Origin` check on `/mcp` (`.claude/rules/mcp.md`).
- The flat "bulletin" layout withdrawn (`.claude/rules/content.md`).

## Process log

Times are UTC, with Central in brackets where it matters.

- **07:41–07:48** Orientation: `CLAUDE.md`, the seven rule files, the three
  skills, every earlier audit and investigation (headings, and the
  2026-10-11 and 2026-11-10 audits in full), `src/registry.js` (29 pages, so
  58 page URLs, and 19 endpoints), the router's non-page routes,
  `.github/workflows/deploy.yml`, and the open backlog (issues #94–#96, #275,
  #276, #281, #294, #312, #315, #334; PR #311).

## Re-run commands

_Collected at the end._
