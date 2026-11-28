import { describe, expect, it } from 'vitest';
import { gradeHeaders } from '../shared/headers';

const strong = {
  'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
  'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=()',
};

const verdict = (headers: Record<string, string>, key: string, https = true) =>
  gradeHeaders(headers, https).checks.find((c) => c.key === key)?.verdict;

describe('gradeHeaders', () => {
  it('gives a well-configured site an A', () => {
    const g = gradeHeaders(strong, true);
    expect(g.grade).toBe('A');
    expect(g.score).toBe(100);
  });

  it('fails plain http outright', () => {
    expect(verdict(strong, 'hsts', false)).toBe('fail');
  });

  it('warns on a short HSTS max-age and says how short', () => {
    const g = gradeHeaders({ ...strong, 'strict-transport-security': 'max-age=3600' }, true);
    const hsts = g.checks.find((c) => c.key === 'hsts')!;
    expect(hsts.verdict).toBe('warn');
    expect(hsts.note).toMatch(/^max-age is 1 hour;/);
  });

  it("warns on a CSP that allows inline scripts, unless it uses nonces", () => {
    expect(verdict({ ...strong, 'content-security-policy': "script-src 'self' 'unsafe-inline'" }, 'csp')).toBe('warn');
    expect(verdict({ ...strong, 'content-security-policy': "script-src 'nonce-abc' 'unsafe-inline' 'strict-dynamic'" }, 'csp')).toBe('pass');
  });

  it('accepts either X-Frame-Options or frame-ancestors', () => {
    const { 'content-security-policy': _, ...noCsp } = strong;
    expect(verdict({ ...noCsp, 'x-frame-options': 'SAMEORIGIN' }, 'framing')).toBe('pass');
    expect(verdict(noCsp, 'framing')).toBe('warn');
  });

  it('flags version numbers in Server and X-Powered-By', () => {
    expect(verdict({ ...strong, server: 'Apache/2.4.41 (Ubuntu)' }, 'server')).toBe('warn');
    expect(verdict({ ...strong, server: 'cloudflare' }, 'server')).not.toBe('warn');
    expect(verdict({ ...strong, 'x-powered-by': 'PHP/7.4.3' }, 'powered')).toBe('warn');
  });

  it('scores a bare response', () => {
    // four warnings over https; over http the HSTS warning becomes a failure
    expect(gradeHeaders({}, true)).toMatchObject({ score: 60, grade: 'C' });
    expect(gradeHeaders({}, false)).toMatchObject({ score: 45, grade: 'D' });
  });
});
