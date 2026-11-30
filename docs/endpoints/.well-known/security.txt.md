# `GET /.well-known/security.txt`

RFC 9116 security contact.

| | |
|---|---|
| **Handler** | inline in `routeRequest` |
| **Content-type** | `text/plain; charset=utf-8` |
| **Cache** | `public, max-age=86400` |

## Body

```
# Security contact for crosbynews.com
Contact: mailto:security@crosbynews.com
Expires: 2027-10-01T00:00:00.000Z
Preferred-Languages: en
Canonical: https://crosbynews.com/.well-known/security.txt
Policy: https://github.com/reloru/new-relo/blob/main/SECURITY.md
```

Built by `securityTxt()` (`src/discovery.js`).

**`Expires` is a fixed date, `SECURITY_TXT_EXPIRES`, renewed by hand.** Until
2026-11-30 it was computed per request, one year out, so it could never go
stale. RFC 9116 §2.5.5 makes `Expires` the point after which the file "is
considered stale and should not be used" and recommends less than a year
ahead: a value that moves with every request no longer says whether anyone
still reads the mailbox (2026-11-30 audit, LIVE-3).

To renew: set `SECURITY_TXT_EXPIRES` to a date under a year ahead and change
the literal in `scripts/test-routes.mjs`. `scripts/check-renewals.mjs` fails
from 30 days before the date; it runs as the "Renewal reminders" job in
`.github/workflows/deploy.yml`, which is not a required check, so an expiring
date shows red without blocking merges.

## The Cloudflare override gotcha

Cloudflare's **zone-managed security.txt** (dashboard → Security Center)
silently overrides this route at the edge with its own body. It was found
enabled during the 2026-07-02 audit and disabled.

**Keep it OFF.** If the served file ever lacks the `Policy:` line or shows an
`Expires` other than `SECURITY_TXT_EXPIRES`, check that setting first.

## Contact address

Must match `/contact` and stay a real iCloud mailbox — it is also a DMARC `rua`
recipient. See `docs/pages/contact.md`.

## Advertised by

`llms.txt`'s `## Optional` section and the `/sitemap` page.
