import { TAG_LABEL } from './tags.js';
import type { Report, Verdict } from './types.js';

export interface Finding {
  verdict: Verdict;
  text: string;
  section: 'dns' | 'tls' | 'http' | 'headers' | 'tags' | 'email';
}

const ORDER: Record<Verdict, number> = { fail: 0, warn: 1, pass: 2, info: 3 };

/** The short list at the top of the report: what's wrong first, then what's fine. */
export function findings(r: Report): Finding[] {
  const out: Finding[] = [];
  const add = (verdict: Verdict, section: Finding['section'], text: string) => out.push({ verdict, section, text });

  if (!r.dns.ok && !isIpHost(r.host)) add('fail', 'dns', r.dns.error);

  if (!r.tls.ok) add('fail', 'tls', `No working HTTPS on ${r.tlsHost}. ${r.tls.error}`);
  else {
    const t = r.tls.data;
    if (t.daysLeft < 0) add('fail', 'tls', `The certificate for ${r.tlsHost} expired ${-t.daysLeft} days ago.`);
    else if (!t.coversHost) add('fail', 'tls', `The certificate is for ${t.subject || 'another name'}, not ${r.tlsHost}.`);
    else if (!t.authorized) add('fail', 'tls', `Browsers won't trust the certificate: ${trustProblem(t.authError)}`);
    else if (t.daysLeft < 14) add('fail', 'tls', `The certificate expires in ${t.daysLeft} days.`);
    else if (t.daysLeft < 30) add('warn', 'tls', `The certificate expires in ${t.daysLeft} days.`);
    else add('pass', 'tls', `Certificate valid for another ${t.daysLeft} days, issued by ${t.issuer || 'an unknown issuer'}.`);
  }

  if (!r.http.ok) add('fail', 'http', r.http.error);
  else {
    const h = r.http.data;
    const redirects = h.hops.length - 1;
    const total = h.hops.reduce((sum, hop) => sum + hop.ms, 0);
    const via = redirects === 0 ? '' : redirects === 1 ? ' after 1 redirect' : ` after ${redirects} redirects`;
    if (h.status >= 400) add('fail', 'http', `The page answers with HTTP ${h.status}${via}.`);
    else add('pass', 'http', `The page loads (HTTP ${h.status})${via}, ${total} ms in total.`);
    if (r.target.startsWith('http://') && !h.finalUrl.startsWith('https://')) add('fail', 'http', 'Plain http is not redirected to https.');
    if (redirects >= 3) add('warn', 'http', `${redirects} redirects before the page. Each one adds a round trip.`);
    if (h.ttfbMs > 1200) add('warn', 'http', `Slow first response: ${h.ttfbMs} ms.`);
    if (h.htmlBytes > 50_000 && !h.encoding) add('warn', 'http', `The HTML (${Math.round(h.htmlBytes / 1024)} KB) is sent uncompressed.`);
  }

  if (r.headers) {
    const g = r.headers.grade;
    const missing = r.headers.checks.filter((c) => c.verdict === 'warn' || c.verdict === 'fail').map((c) => c.label);
    const verdict: Verdict = g === 'A' ? 'pass' : g === 'B' || g === 'C' ? 'warn' : 'fail';
    add(verdict, 'headers', missing.length ? `Security headers grade ${g}. To fix: ${missing.join(', ')}.` : `Security headers grade ${g}.`);
  }

  if (r.http.ok) {
    const held = r.tags.filter((t) => t.state === 'consent');
    for (const t of held) add('warn', 'tags', `${TAG_LABEL[t.kind]} ${t.id} waits for cookie consent, so visitors who never accept aren't counted.`);
    if (r.tags.some((t) => t.kind === 'ua')) add('warn', 'tags', 'A Universal Analytics ID is still on the page. Google stopped collecting UA data in 2023.');
    const live = r.tags.filter((t) => t.state === 'loads');
    if (live.length) add('pass', 'tags', `Tags loading on the page: ${live.map((t) => t.id).join(', ')}.`);
    if (!r.tags.length) add('info', 'tags', 'No tracking tags in the page source. Tags added later by JavaScript would not show here.');
  }

  if (r.dns.ok && r.dns.data.mx.length) {
    const { mailDomain, spf, dmarc } = r.dns.data;
    if (!spf) add('warn', 'email', `${mailDomain} receives email but has no SPF record, so its mail is easier to spoof.`);
    const policy = dmarc ? dmarcPolicy(dmarc) : null;
    if (!dmarc) add('warn', 'email', `${mailDomain} has no DMARC record.`);
    else if (policy === 'none') add('info', 'email', `DMARC on ${mailDomain} is p=none: spoofed mail is reported, not blocked.`);
    if (spf && (policy === 'quarantine' || policy === 'reject')) add('pass', 'email', `SPF and DMARC (p=${policy}) are set for ${mailDomain}.`);
  }

  return out.sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict]);
}

export function dmarcPolicy(record: string): string | null {
  const m = /(?:^|;)\s*p\s*=\s*(\w+)/i.exec(record);
  return m ? m[1].toLowerCase() : null;
}

const TRUST: Record<string, string> = {
  DEPTH_ZERO_SELF_SIGNED_CERT: 'it is self-signed.',
  SELF_SIGNED_CERT_IN_CHAIN: 'the chain ends in a self-signed certificate.',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'the intermediate certificate is missing from the server config.',
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY: 'the intermediate certificate is missing from the server config.',
  CERT_HAS_EXPIRED: 'it has expired.',
  CERT_NOT_YET_VALID: 'it is not valid yet. Check the server clock.',
};

export function trustProblem(code: string | null): string {
  return (code && TRUST[code]) || `${code ?? 'unknown reason'}.`;
}

export function isIpHost(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':');
}
