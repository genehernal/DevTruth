import { describe, expect, it } from 'vitest';
import { dmarcPolicy, findings } from '../shared/findings';
import type { DnsData, HttpData, Report, TlsData } from '../shared/types';

const dns: DnsData = {
  a: ['203.0.113.10'],
  aaaa: [],
  cname: [],
  ns: ['ns1.example.net'],
  nsZone: 'example.com',
  mx: [{ exchange: 'mx.example.net', priority: 10 }],
  txt: [],
  caa: [],
  spf: 'v=spf1 include:_spf.example.net ~all',
  dmarc: 'v=DMARC1; p=reject; rua=mailto:d@example.com',
  mailDomain: 'example.com',
};

const tls: TlsData = {
  authorized: true,
  authError: null,
  subject: 'example.com',
  issuer: "Let's Encrypt",
  validFrom: '2026-10-01T00:00:00.000Z',
  validTo: '2027-01-01T00:00:00.000Z',
  daysLeft: 60,
  altNames: ['example.com', 'www.example.com'],
  coversHost: true,
  protocol: 'TLSv1.3',
  alpn: 'h2',
};

const http: HttpData = {
  hops: [
    { url: 'https://example.com/', status: 301, location: 'https://www.example.com/', ms: 40 },
    { url: 'https://www.example.com/', status: 200, location: null, ms: 120 },
  ],
  finalUrl: 'https://www.example.com/',
  status: 200,
  ttfbMs: 120,
  headers: {},
  contentType: 'text/html',
  encoding: 'br',
  transferBytes: 9000,
  htmlBytes: 40000,
  truncated: false,
};

function report(over: Partial<Report> = {}): Report {
  return {
    input: 'example.com',
    target: 'https://example.com/',
    host: 'example.com',
    checkedAt: '2026-11-28T00:00:00.000Z',
    region: 'sin1',
    durationMs: 400,
    dns: { ok: true, ms: 30, data: dns },
    tlsHost: 'www.example.com',
    tls: { ok: true, ms: 50, data: tls },
    http: { ok: true, ms: 160, data: http },
    tags: [],
    platform: null,
    headers: { grade: 'A', score: 100, checks: [] },
    ...over,
  };
}

const texts = (r: Report) => findings(r).map((f) => `${f.verdict}: ${f.text}`);

describe('findings', () => {
  it('lists problems before passes', () => {
    const r = report({ tags: [{ kind: 'ga4', id: 'G-ABC123XYZ9', state: 'consent' }] });
    const order = findings(r).map((f) => f.verdict);
    expect(order.indexOf('warn')).toBeLessThan(order.indexOf('pass'));
  });

  it('explains a consent-blocked tag in plain words', () => {
    const r = report({ tags: [{ kind: 'ga4', id: 'G-7XK2M4QP9R', state: 'consent' }] });
    expect(texts(r)).toContain("warn: Google Analytics 4 G-7XK2M4QP9R waits for cookie consent, so visitors who never accept aren't counted.");
  });

  it('fails an expired or soon-expiring certificate', () => {
    expect(texts(report({ tls: { ok: true, ms: 1, data: { ...tls, daysLeft: -3 } } }))[0]).toMatch(/^fail: .*expired 3 days ago/);
    expect(texts(report({ tls: { ok: true, ms: 1, data: { ...tls, daysLeft: 9 } } }))[0]).toMatch(/^fail: .*expires in 9 days/);
    expect(texts(report({ tls: { ok: true, ms: 1, data: { ...tls, daysLeft: 20 } } }))[0]).toMatch(/^warn: .*expires in 20 days/);
  });

  it('names the usual cause of an untrusted chain', () => {
    const r = report({ tls: { ok: true, ms: 1, data: { ...tls, authorized: false, authError: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' } } });
    expect(texts(r)[0]).toMatch(/intermediate certificate is missing/);
  });

  it('catches http that never moves to https', () => {
    const r = report({
      target: 'http://example.com/',
      http: { ok: true, ms: 1, data: { ...http, hops: [{ url: 'http://example.com/', status: 200, location: null, ms: 80 }], finalUrl: 'http://example.com/' } },
    });
    expect(texts(r)).toContain('fail: Plain http is not redirected to https.');
  });

  it('checks mail records only for domains that receive mail', () => {
    const noMail = report({ dns: { ok: true, ms: 1, data: { ...dns, mx: [], spf: null, dmarc: null } } });
    expect(findings(noMail).filter((f) => f.section === 'email')).toEqual([]);

    const weak = report({ dns: { ok: true, ms: 1, data: { ...dns, spf: null, dmarc: 'v=DMARC1; p=none' } } });
    expect(texts(weak)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^warn: .*no SPF record/), expect.stringMatching(/^info: DMARC .* p=none/)]),
    );
  });

  it('does not call a missing DNS answer a failure when an IP was entered', () => {
    const r = report({ host: '203.0.113.10', dns: { ok: false, ms: 0, error: 'An IP address was entered.' } });
    expect(findings(r).some((f) => f.section === 'dns')).toBe(false);
  });
});

describe('dmarcPolicy', () => {
  it('reads p= and ignores sp=', () => {
    expect(dmarcPolicy('v=DMARC1; sp=none; p=quarantine')).toBe('quarantine');
    expect(dmarcPolicy('v=DMARC1;p=REJECT')).toBe('reject');
    expect(dmarcPolicy('v=DMARC1')).toBeNull();
  });
});
