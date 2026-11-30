// Dates in the source that a person has to renew. Fails from 30 days before
// each one, so a red "Renewal reminders" job in CI says what to change and
// where. That job is deliberately not a required check: a date running out
// must not block an unrelated merge.
//
// Run: node scripts/check-renewals.mjs

import { SECURITY_TXT_EXPIRES } from "../src/discovery.js";

const DAY = 86400000;
const RENEWALS = [
  {
    what: "security.txt Expires",
    when: SECURITY_TXT_EXPIRES,
    how: "set SECURITY_TXT_EXPIRES in src/discovery.js to a date under a year ahead, and the literal in scripts/test-routes.mjs",
  },
];

let due = 0;
for (const r of RENEWALS) {
  const days = Math.floor((Date.parse(r.when) - Date.now()) / DAY);
  if (!Number.isFinite(days)) {
    due++;
    console.error(`${r.what}: unparseable date ${r.when}`);
  } else if (days < 30) {
    due++;
    console.error(`${r.what} ${days < 0 ? "expired" : "expires"} ${r.when} (${days} days): ${r.how}.`);
  } else {
    console.log(`${r.what}: ${r.when}, ${days} days ahead.`);
  }
}
process.exit(due ? 1 : 0);
