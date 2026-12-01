# `POST /mcp` — MCP JSON-RPC transport

The Model Context Protocol server. Stateless, Streamable HTTP, JSON-RPC 2.0.
**Dual-era**: it serves legacy clients (an `initialize` handshake, protocol
versions 2025-03-26, 2025-06-18 and 2025-11-25) and modern clients
(2026-07-28, per-request `_meta`, no handshake) on the same endpoint, as the
2026-07-28 "Backward Compatibility" section allows.

**`GET /mcp` is a different interface** — a human explainer page, documented in
`docs/pages/mcp.md`, which also records the full method-dispatch order.

| | |
|---|---|
| **Handlers** | `mcpHandle(msg, env)` (legacy) and `mcpHandleModern(msg, env, headers)` (2026-07-28), both in `src/mcp/server.js`, dispatched from `routeRequest` |
| **Methods** | `POST` for the protocol; `OPTIONS` → 204; `GET`/`HEAD` → the page (or 405 for `Accept: text/event-stream`); anything else → 405 |
| **CORS** | `MCP_CORS`; allowed request headers include `mcp-protocol-version`, `mcp-method` and `mcp-name` |
| **Language** | English-only. `POST /es/mcp` **404s** — that path is a page, not an endpoint. |
| **Registry** | published as `com.crosbynews/weather`, `remotes: [{streamable-http, https://crosbynews.com/mcp}]` |
| **Anthropic directory** | ready to submit — checklist and portal fields in `docs/ops/anthropic-directory.md` |
| **Origin** | not checked, deliberately. 2025-11-25 and 2026-07-28 require a 403 only for an *invalid* `Origin`; for a public, read-only server with no credentials every origin is valid, so nothing is rejected. A strict `Origin` check is also a documented cause of Claude connector `initialize` timeouts |
| **Rate limit** | one Cloudflare zone rule, not Worker code: `/mcp` is blocked with HTTP 429 (JSON-RPC error `-32000` body) for 10 s after 100 requests in 10 s from one IP in one colo. Anthropic egress `160.79.104.0/21` is exempt through a custom skip rule. `docs/ops/cloudflare-zone.md` |
| **Tests** | `scripts/test-mcp-server.mjs` (CI step "Check MCP server contract"); `scripts/test-mcp-modern.mjs` (CI step "Check MCP dual-era contract": status codes, headers, both eras through the real Worker) |

## Which era a request is

A request is **modern** only when all of these hold (`isModernMessage()`):

1. the body is a single JSON-RPC message, and its method is not `initialize`;
2. `params._meta["io.modelcontextprotocol/protocolVersion"]` is present and
   is **not** one of `MCP_LEGACY_VERSIONS`;
3. the request has an `MCP-Protocol-Version` header, **or** the `_meta`
   version is one we serve (`2026-07-28`).

With the header, validation is strict: every standard header is required
and must match the body. Without it (the MCP Playground scanner sends every
2026 request this way), a missing `Mcp-Method` or `Mcp-Name` is accepted, but
one that is sent must still match the body (400 `-32020`). The spec lets a
server that supports pre-2025-06-18 clients read a header-less request as
2025-03-26; the 2026 result returned here is also a valid 2025-03-26 result,
since 2025 results may carry extra fields.

Everything else, batches included, takes the legacy path, which is unchanged.
The header alone never selects the modern path: legacy clients send it after
`initialize`. Each exclusion is something 2026-07-28 allows a dual-era server,
and each matches traffic the first 1.9.0 deploy wrongly rejected (2026-11-17):

- `initialize` always selects legacy semantics: a dual-era server "selects
  its behavior from how the client opens" (Versioning, Backward
  Compatibility). A client sent `initialize` with a 2026 `_meta` and got 404.
- A legacy `_meta` version is a legacy request with extra `_meta`, which the
  2025 revisions permit. A 2025-06-18 client stamps `_meta` and the 2026
  headers on every request; 231 of its requests got -32022 in about nine hours.
- No `MCP-Protocol-Version` header with an unknown `_meta` version: "A
  server that supports clients implementing protocol versions earlier than
  `2025-06-18` ... **MAY** treat a request that omits the header as protocol
  version `2025-03-26`" (Streamable HTTP, Protocol Version Header). Before
  the lenient branch above, the MCP Playground security scanner's header-less
  `server/discover` got -32020 and it reported no 2026-07-28 support.

## Modern requests (2026-07-28)

Checked in this order; the first failure answers:

| Check | Failure |
|---|---|
| `_meta` version is a string | **400**, `-32602` |
| `MCP-Protocol-Version` header, when sent, equal to the `_meta` version | **400**, `-32020` HeaderMismatch |
| `Mcp-Method` equal to `method` (required when the version header is sent) | **400**, `-32020` |
| `Mcp-Name` equal to `params.name` (`tools/call`, `prompts/get`) or `params.uri` (`resources/read`), after decoding `=?base64?…?=` (required when the version header is sent) | **400**, `-32020` |
| version is in `MCP_MODERN_VERSIONS` (`2026-07-28`) | **400**, `-32022` UnsupportedProtocolVersion, `data: {supported, requested}`; `supported` is every version, newest first |
| `_meta` has `io.modelcontextprotocol/clientCapabilities` (an object) | **400**, `-32602` (`clientInfo` is optional in the schema and is not required) |
| a notification (no `id`) | **202**, no body (2026-07-28 defines no client notifications over HTTP) |
| method is one of `server/discover`, `tools/list`, `tools/call`, `prompts/list`, `prompts/get`, `resources/list`, `resources/templates/list`, `resources/read` | **404**, `-32601`; this covers `initialize`, `ping` and `logging/setLevel`, which 2026-07-28 removed |

A served request answers 200 with the same result as the legacy path, plus
`resultType: "complete"` and `_meta["io.modelcontextprotocol/serverInfo"]`.
`server/discover`, the three `*/list` methods, `resources/templates/list` and
`resources/read` are `CacheableResult`s and also carry `ttlMs: 3600000` and
`cacheScope: "public"` (the lists change only with a deploy and are not
per-user). A JSON-RPC error from the handler itself (an unknown tool or
resource, `-32602`) stays a 200. The response's `MCP-Protocol-Version` header
echoes the request's modern version.

`server/discover` returns `supportedVersions` (`2026-07-28`, `2025-11-25`,
`2025-06-18`, `2025-03-26`), the same `capabilities` and `instructions` as
`initialize`, and `serverInfo` in `_meta`. A bare `server/discover` with no
`_meta` is malformed by the spec, but the legacy path answers it with the same
result: it is a read with no version-dependent meaning, and probes send it
that way.

## Request and batching (legacy)

A single JSON-RPC message, or an array of them. Each is handled in turn.

- Unparseable body → **400** with `{-32700, "Parse error"}`
- A batch containing only notifications produces no responses → **202**, no body
- Otherwise → 200 with a single object, or an array matching the request

## No SSE stream

A strict client opening the optional SSE stream sends `GET` with
`Accept: text/event-stream`. We do not offer it, so that gets **405** with
`Allow: POST, OPTIONS` — the `Allow` omits GET deliberately, as the spec's "no
SSE here" signal. That check runs *before* markdown negotiation so it wins for a
combined `Accept`.

## Methods (legacy path)

| Method | Behavior |
|---|---|
| `initialize` | Echoes a requested `protocolVersion` **only if it is in `MCP_LEGACY_VERSIONS`** (`2025-03-26`, `2025-06-18`, `2025-11-25`); otherwise answers `2025-11-25`. It never answers `2026-07-28`, which has no handshake. Returns `serverInfo` and prose `instructions`. |
| `server/discover` | as on the modern path (see above), when sent without `_meta` |
| `ping` | `{}` |
| `tools/list` | `mcpTools()` |
| `tools/call` | `mcpCallTool(name, args, env)`, in this order: (1) unknown tool → JSON-RPC **`-32602`**, before any KV read; (2) `validateToolArgs()` checks the arguments against the tool's own `inputSchema` and returns an **`isError: true` result** on failure, also before any KV read (see *Argument validation*); (3) the tool runs, and a data-load failure becomes an **`isError: true` result** naming the feed and the human page (`MCP_TOOL_SOURCES`), with the upstream detail kept in parentheses. Tool-level failures are results, not JSON-RPC errors, which is the MCP convention and lets the model read and act on them. |
| `prompts/list` | `mcpPrompts()` |
| `prompts/get` | `mcpGetPrompt(name, env)` |
| `resources/list` | `MCP_RESOURCES` |
| `resources/read` | `mcpReadResource(uri)`; unknown URI → `-32602` |
| `resources/templates/list` | `{resourceTemplates: []}`. There are no templated resources, but clients ask because `resources` is advertised; it answered `-32601` until 2026-11-17 |
| anything else | `-32601` for a request; **no response** for a notification (e.g. `notifications/initialized`) |

Invalid envelope (missing `jsonrpc: "2.0"` or a non-string `method`) → `-32600`,
or no response at all if it had no `id`.

## Tools

Seventeen: `get_current_conditions`, `get_forecast` (optional `hours` 1–48, the
full KV hourly supply, counted from the hour covering the clock), `get_alerts`, `get_tropical_outlook`, `get_pollen`,
`get_burn_ban`, `get_air_quality`, `get_crosby_news`, `get_school_events`,
`get_river_levels`, `get_traffic`, `get_fishing`, `get_emergency_contacts`,
`get_radar`, and three that read the D1 record instead of KV:
`get_flood_history` (`src/mcp/history-tools.js`, built on `loadGaugePage`),
`get_warning_history` (built on `loadHistory`), and `get_rainfall`
(`src/mcp/rain-tools.js`, built on `loadRain`), so each agrees with its page by
construction. `scripts/test-mcp-server.mjs` fails if any tool name is missing
from llms.txt, the agent skill, `/developers` (both languages) or README.

- Every tool carries `MCP_READ_ONLY` annotations (`readOnlyHint: true`,
  `openWorldHint: false`) so clients can skip per-call confirmation, plus
  `annotations.title` — the field the Anthropic directory reads for its listing.
  `mcpTools()` copies it from the top-level `title`, so the two cannot drift.
- Every **data** tool declares an `outputSchema` — shallow and permissive, since
  NWS and NHC objects pass through with more fields than are enumerated. Full
  docs live in `/openapi.json`.
- The two parameters, `get_forecast.hours` (1–48) and `get_school_events.limit`
  (1–60, default 15), are **validated, never clamped**: a non-integer, an
  out-of-range value (including `hours: 0`) or an unknown argument returns
  `isError` with the allowed range and what omitting it does (`MCP_OMIT_HINTS`).
  `null` counts as omitted. Until v1.7.1 these were silently clamped or fell back
  to the default, which Anthropic's directory review criteria reject ("validate
  inputs and return actionable error messages rather than silently accepting
  invalid data"). Only `type: integer` with `minimum`/`maximum` is implemented;
  `scripts/test-mcp-server.mjs` fails if a tool gains a parameter of any other
  type, so a new parameter cannot skip validation.
- `get_current_conditions` adds normalized `dewpointF` / `humidityPercent`
  alongside the raw NWS fields.
- **`get_radar` is the exception**: its result is an inline base64 GIF fetched
  server-side from the NWS KHGX still, with a text fallback when the upstream is
  down. Being an image, it has no `structuredContent` and no `outputSchema`.

## Usage counters

Every message through this endpoint is counted in aggregate: method, tool name,
outcome class and elapsed ms, plus the `clientInfo.name` sent at `initialize`.
Recording happens in the router's dispatch loop via `mcpRecord()`
(`src/mcp/metrics.js`) — it is never awaited, cannot throw into the protocol
path, and hands the KV write to `ctx.waitUntil`, so **no byte of the JSON-RPC
response and no part of its latency depends on it**.

No addresses, user agents, tool arguments or request contents are stored. Read
the totals at `GET /api/mcp-usage`; the full contract is in
`docs/endpoints/api/mcp-usage.md`. `MCP_METRICS` in `wrangler.jsonc` is the kill
switch.

## Prompt

`crosby_briefing` — `prompts/get` composes live weather, alerts, news and school
events server-side into a self-contained briefing prompt, plus river gauges above
normal, active Atlantic storms, Crosby-corridor road incidents, and Heavy-or-worse
pollen readings, **each only when present**.

## Resources

`llms.txt` and `openapi.json`, readable in-protocol via `resources/read`.

## Tool-name drift

Five hand-maintained prose surfaces name the tools and go stale silently:
`CROSBY_WEATHER_SKILL`, `llmsTxt()`, `DEVELOPERS`, `DEVELOPERS_ES`, and
`README.md`. `mcpTools()` is the generated list; `mcpServerCard()` derives from
it and cannot drift; the `initialize` `instructions` string names no tools.

**Adding or renaming a tool also means bumping `server.json`'s `version` and
`MCP_SERVER_INFO.version` in the same PR.** Bumping does not publish — the
registry listing only moves when someone runs the publish flow.

## Discovery

- `/mcp/server-card`: the SEP-2127 Server Card (`docs/endpoints/mcp/server-card.md`).
- `/.well-known/ai-catalog.json`: the AI Catalog that lists it
  (`docs/endpoints/.well-known/ai-catalog.json.md`), also advertised by
  `rel="ai-catalog"` in the homepage `Link` header.
- `/.well-known/mcp/server-card.json`: the older card, with the tool list
  (`docs/endpoints/.well-known/mcp/server-card.json.md`).
