import type { HeaderCheck, HeaderGrade } from './types.js';

const HALF_YEAR = 15_552_000;

function span(seconds: number): string {
  if (seconds >= 86_400) return `${Math.round(seconds / 86_400)} days`;
  if (seconds >= 3600) return `${Math.round(seconds / 3600)} hour${seconds >= 5400 ? 's' : ''}`;
  return `${seconds} seconds`;
}

/** Grade the security headers of the final response. Each warning costs 10 points, each failure 25. */
export function gradeHeaders(headers: Record<string, string>, https: boolean): HeaderGrade {
  const h = (k: string) => headers[k] ?? null;
  const checks: HeaderCheck[] = [];

  const hsts = h('strict-transport-security');
  const maxAge = Number(hsts?.match(/max-age=(\d+)/i)?.[1] ?? 0);
  checks.push(
    !https
      ? { key: 'hsts', label: 'HTTPS', verdict: 'fail', value: null, note: 'The page is served over plain http.' }
      : !hsts
        ? { key: 'hsts', label: 'Strict-Transport-Security', verdict: 'warn', value: null, note: 'Missing. Browsers may still try plain http first.' }
        : maxAge < HALF_YEAR
          ? { key: 'hsts', label: 'Strict-Transport-Security', verdict: 'warn', value: hsts, note: `max-age is ${span(maxAge)}; 180 days or more is the usual minimum.` }
          : { key: 'hsts', label: 'Strict-Transport-Security', verdict: 'pass', value: hsts, note: `Browsers stick to https for ${Math.round(maxAge / 86400)} days.` },
  );

  const csp = h('content-security-policy');
  const cspRO = h('content-security-policy-report-only');
  checks.push(
    csp
      ? /'unsafe-inline'/.test(csp.match(/script-src[^;]*/)?.[0] ?? csp.match(/default-src[^;]*/)?.[0] ?? '') && !/'nonce-|'strict-dynamic'/.test(csp)
        ? { key: 'csp', label: 'Content-Security-Policy', verdict: 'warn', value: csp, note: "Present, but scripts may run inline ('unsafe-inline'), which weakens it." }
        : { key: 'csp', label: 'Content-Security-Policy', verdict: 'pass', value: csp, note: 'Limits where scripts and other content can load from.' }
      : { key: 'csp', label: 'Content-Security-Policy', verdict: 'warn', value: cspRO, note: cspRO ? 'Only in report-only mode, so nothing is enforced yet.' : 'Missing. Nothing limits where scripts can load from.' },
  );

  const xcto = h('x-content-type-options');
  checks.push(
    xcto?.toLowerCase() === 'nosniff'
      ? { key: 'xcto', label: 'X-Content-Type-Options', verdict: 'pass', value: xcto, note: "Browsers won't guess file types." }
      : { key: 'xcto', label: 'X-Content-Type-Options', verdict: 'warn', value: xcto, note: 'Should be "nosniff".' },
  );

  const xfo = h('x-frame-options');
  const frameAncestors = /frame-ancestors/i.test(csp ?? '');
  checks.push(
    xfo || frameAncestors
      ? { key: 'framing', label: 'Clickjacking protection', verdict: 'pass', value: xfo ?? 'CSP frame-ancestors', note: "Other sites can't load the page in a frame." }
      : { key: 'framing', label: 'Clickjacking protection', verdict: 'warn', value: null, note: 'No X-Frame-Options or frame-ancestors. Any site can frame the page.' },
  );

  const ref = h('referrer-policy');
  checks.push(
    ref
      ? { key: 'referrer', label: 'Referrer-Policy', verdict: 'pass', value: ref, note: 'Controls how much of the URL is shared with other sites.' }
      : { key: 'referrer', label: 'Referrer-Policy', verdict: 'info', value: null, note: 'Not set; browsers fall back to a safe default.' },
  );

  const perm = h('permissions-policy');
  checks.push(
    perm
      ? { key: 'permissions', label: 'Permissions-Policy', verdict: 'pass', value: perm, note: "Turns off browser features the site doesn't use." }
      : { key: 'permissions', label: 'Permissions-Policy', verdict: 'info', value: null, note: 'Not set. Optional, but nice to have.' },
  );

  const server = h('server');
  if (server && /\d/.test(server)) {
    checks.push({ key: 'server', label: 'Server header', verdict: 'warn', value: server, note: 'Shows the exact server version, which helps attackers.' });
  }
  const powered = h('x-powered-by');
  if (powered) {
    checks.push({ key: 'powered', label: 'X-Powered-By', verdict: 'warn', value: powered, note: 'Advertises the software behind the site. Safe to remove.' });
  }

  const score = Math.max(0, checks.reduce((s, c) => s - (c.verdict === 'fail' ? 25 : c.verdict === 'warn' ? 10 : 0), 100));
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 45 ? 'D' : 'F';
  return { grade, score, checks };
}
