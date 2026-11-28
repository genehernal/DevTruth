import { describe, expect, it } from 'vitest';
import { parseTarget } from '../shared/target';

const href = (input: string) => {
  const r = parseTarget(input);
  return 'url' in r ? r.url.href : r.error;
};

describe('parseTarget', () => {
  it('adds https to a bare domain', () => {
    expect(href('example.com')).toBe('https://example.com/');
    expect(href('  www.example.com/shop?x=1  ')).toBe('https://www.example.com/shop?x=1');
  });

  it('keeps an explicit http scheme and drops the fragment', () => {
    expect(href('http://example.com/#top')).toBe('http://example.com/');
  });

  it('rejects things that are not public web addresses', () => {
    for (const bad of ['', 'localhost', 'ftp://example.com', 'javascript:alert(1)', 'not a site', 'intranet']) {
      expect('error' in parseTarget(bad), bad).toBe(true);
    }
  });

  it('rejects credentials and unusual ports', () => {
    expect(href('https://user:pass@example.com')).toMatch(/username or password/);
    expect(href('example.com:8080')).toMatch(/standard web ports/);
    expect(href('example.com:443')).toBe('https://example.com/');
  });

  it('allows other ports only when asked', () => {
    const r = parseTarget('http://127.0.0.1:8080/', { anyPort: true });
    expect('url' in r && r.url.port).toBe('8080');
  });
});
