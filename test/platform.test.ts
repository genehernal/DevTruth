import { describe, expect, it } from 'vitest';
import { detectPlatform } from '../shared/platform';

describe('detectPlatform', () => {
  it('reads a Shopify store and its theme', () => {
    const p = detectPlatform(
      { 'x-shopid': '123', server: 'cloudflare', 'cf-ray': 'abc' },
      `<script>Shopify.theme = {"name":"Dawn","id":1};</script><link href="//cdn.shopify.com/s/files/x.css">`,
    );
    expect(p.platform).toBe('Shopify');
    expect(p.theme).toBe('Dawn');
    expect(p.hosting).toContain('Cloudflare');
  });

  it('reads a WordPress theme and plugins', () => {
    const p = detectPlatform(
      {},
      `<link href="/wp-content/themes/Avada/style.css"><script src="/wp-content/plugins/woocommerce/a.js"></script><script src="/wp-content/plugins/fusion-builder/b.js"></script>`,
    );
    expect(p.platform).toBe('WordPress');
    expect(p.theme).toBe('Avada');
    expect(p.plugins).toEqual(expect.arrayContaining(['woocommerce', 'fusion-builder']));
  });

  it('recognises Wix and a Vercel-hosted Next.js app', () => {
    expect(detectPlatform({ 'x-wix-request-id': '1' }, '').platform).toBe('Wix');
    const next = detectPlatform({ 'x-vercel-id': 'sin1::abc', server: 'Vercel' }, '<script id="__NEXT_DATA__" type="application/json">{}</script>');
    expect(next.framework).toBe('Next.js');
    expect(next.hosting).toContain('Vercel');
  });

  it('says nothing when there is nothing to go on', () => {
    const p = detectPlatform({}, '<html><body>hi</body></html>');
    expect(p.platform).toBeNull();
    expect(p.hosting).toEqual([]);
  });
});
