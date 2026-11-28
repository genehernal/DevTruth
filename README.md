# DevTruth

Paste a domain, get one page that says what the site is actually serving: DNS, the certificate, every redirect, security headers, tracking tags, the platform it runs on, and its mail records.

**Live:** https://dev-truth.vercel.app

## Why I built it

A client's Google Analytics stopped reporting. The tag was still on the page, Tag Assistant was confusing, and it took a while to find the cause: the theme's cookie banner had rewritten the script to `type="text/plain"` and was only switching it on for visitors who clicked Accept. Most people never did.

Checks like that come up all the time when you look after a mix of Shopify, WordPress and Wix sites. Is the certificate about to expire? Why does this page go through four redirects? Which theme is that? Is SPF set up? Each answer lives in a different tool. DevTruth runs them together and writes the results up as a report that can be printed, saved as PDF, or sent as a link.

## What it checks

| § | Section | Read from |
|---|---|---|
| 1 | DNS records: A, AAAA, CNAME, NS, CAA, TXT | public DNS |
| 2 | Certificate: issuer, expiry, names covered, trust, TLS version, HTTP/2 | a TLS handshake on port 443 |
| 3 | Redirects and response: each hop, status, timing, compression, page size | HTTP requests, following redirects like a browser |
| 4 | Security headers, graded A to F | response headers |
| 5 | Tracking tags: GA4, Google tag, GTM, Google Ads, UA, Meta, TikTok, Clarity, Hotjar, LinkedIn | the HTML |
| 6 | Platform and hosting: Shopify, WordPress (theme, plugins), Wix, Webflow, Squarespace, CDN, server | headers and HTML |
| 7 | Email: MX, SPF, DMARC | public DNS |

Each tag is marked as **loads**, **waits for consent** (held back by a cookie tool such as Cookiebot, CookieYes, Complianz or Avada's privacy mode) or **referenced only** (in a noscript fallback or page data).

### Limits

It reads the HTML a first visit receives, before any JavaScript runs. Tags that GTM adds later won't be listed; the network tab is still the place for those. Sites behind a login or a bot wall show whatever they show to an automated request.

## How it works

- `src/` is the React front end (Vite, TypeScript). No UI library; the styles are one CSS file with a print stylesheet.
- `api/inspect.ts` is a Vercel function. It runs the DNS lookup, the page fetch and the TLS handshake in parallel, each with its own time limit.
- `server/` holds the network code: `dns.ts`, `tls.ts`, `http.ts` (redirects, decompression, size cap) and `guard.ts`.
- `shared/` holds the pure parts used by both sides: URL parsing, tag and platform detection, header grading, and the findings summary.

### Not an open proxy

Because the server makes requests for whoever is using the page, it refuses private and reserved addresses (127.0.0.0/8, 10/8, 172.16/12, 192.168/16, 169.254.169.254, IPv6 loopback and ULA, and so on). The check happens at connect time through a custom `lookup`, so a redirect or a DNS answer that switches to a private IP is caught too. Only ports 80 and 443 are accepted, HTML is capped at 1.5 MB, and each client gets 15 inspections a minute.

## Running it

```bash
npm install
npm run dev        # http://localhost:5173, the API runs inside the Vite dev server
npm test           # vitest
npm run build      # typecheck + production build
```

To try it against a server on your own machine, allow private addresses for that session:

```bash
DEVTRUTH_ALLOW_PRIVATE=1 npm run dev
```

## Deploying

Import the repo in Vercel. The Vite preset is detected and `api/inspect.ts` becomes a function; `vercel.json` sets its time limit and the site's own security headers (it gets an A from itself).

The report shows which region ran the checks. Results such as timings and which CDN edge answered depend on that.
