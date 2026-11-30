// The deploy job runs beside CLOUDFLARE_API_TOKEN, so what it runs must be
// exactly what CI checked (2026-11-30 audit, SEC-3):
//
// - every `wranglerVersion:` in deploy.yml equals the wrangler version in
//   package-lock.json, the one "Build check (dry-run)" installs and tests;
// - every Action in every workflow is pinned to a full commit SHA, with the
//   tag it stands for as a comment, so a retagged release cannot change what
//   runs. Dependabot (github-actions, monthly) moves the SHA and the comment
//   together.
//
// Run: node scripts/check-ci-pins.mjs

import { readFileSync, readdirSync } from "node:fs";

const failures = [];
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const locked = lock.packages?.["node_modules/wrangler"]?.version;
if (!locked) failures.push("package-lock.json has no node_modules/wrangler");

const deploy = readFileSync(".github/workflows/deploy.yml", "utf8");
const pins = [...deploy.matchAll(/wranglerVersion:\s*"?([^"\s]+)"?/g)].map((m) => m[1]);
if (!pins.length) failures.push("deploy.yml sets no wranglerVersion");
for (const v of pins) if (v !== locked) failures.push(`deploy.yml wranglerVersion ${v} is not the lockfile's ${locked}`);
if (!/\n\s+- run: npm ci\n[\s\S]*name: Deploy via Wrangler/.test(deploy.slice(deploy.indexOf("\n  deploy:")))) {
  failures.push("the deploy job no longer runs `npm ci` before deploying, so wrangler-action would install a fresh tree");
}

let uses = 0;
for (const f of readdirSync(".github/workflows").filter((n) => /\.ya?ml$/.test(n))) {
  const text = readFileSync(`.github/workflows/${f}`, "utf8");
  for (const m of text.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/gm)) {
    uses++;
    const [ref, rest] = [m[1], m[2]];
    if (ref.startsWith("./")) continue;
    if (!/@[0-9a-f]{40}$/.test(ref)) failures.push(`${f}: ${ref} is not pinned to a commit SHA`);
    else if (!/#\s*v\d/.test(rest)) failures.push(`${f}: ${ref} has no "# vX.Y.Z" comment naming its tag`);
  }
}
if (uses < 4) failures.push(`found only ${uses} uses: lines; the scan is broken`);

if (failures.length) {
  console.error(`CI pins failed (${failures.length}):\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log(`CI pins OK: wranglerVersion ${locked} matches the lockfile in ${pins.length} steps; ${uses} Action uses pinned to commit SHAs.`);
