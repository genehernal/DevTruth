import { describe, expect, it } from 'vitest';
import { detectTags } from '../shared/tags';

describe('detectTags', () => {
  it('finds a normal gtag install', () => {
    const html = `<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ9"></script>
      <script>window.dataLayer=[];function gtag(){dataLayer.push(arguments)}gtag('config','G-ABC123XYZ9');</script>`;
    expect(detectTags(html)).toEqual([{ kind: 'ga4', id: 'G-ABC123XYZ9', state: 'loads' }]);
  });

  // Avada's privacy mode parks the tag like this until the visitor accepts
  it('marks a tag held back by a consent tool', () => {
    const html = `<script type="text/plain" data-privacy-src="https://www.googletagmanager.com/gtag/js?id=G-7XK2M4QP9R"></script>
      <script type="text/plain" data-privacy-type="tracking">gtag('config', 'G-7XK2M4QP9R');</script>`;
    expect(detectTags(html)).toEqual([{ kind: 'ga4', id: 'G-7XK2M4QP9R', state: 'consent' }]);
  });

  it('prefers "loads" when the same ID appears both ways', () => {
    const html = `<script type="text/plain" data-cookieconsent="statistics">gtag('config','G-ABC123XYZ9')</script>
      <script src="https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ9"></script>`;
    expect(detectTags(html)[0].state).toBe('loads');
  });

  it('treats a noscript-only GTM container as referenced', () => {
    const html = `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-K9X2LQ"></iframe></noscript>`;
    expect(detectTags(html)).toEqual([{ kind: 'gtm', id: 'GTM-K9X2LQ', state: 'mentioned' }]);
  });

  it('tells Google products apart by prefix', () => {
    const html = `<script>gtag('config','AW-123456789');gtag('config','GT-ABCD1234');ga('create','UA-12345-1')</script>`;
    expect(detectTags(html).map((t) => t.kind).sort()).toEqual(['google-ads', 'google-tag', 'ua']);
  });

  it('finds Meta, TikTok, Clarity, Hotjar and LinkedIn', () => {
    const html = `<script>
      fbq('init', '123456789012345');
      ttq.load('C4ABCDEFGHIJKLMNOP12');
      (function(c,l,a,r,i,t,y){})(window, document, "clarity", "script", "abcd1234ef");
      (function(h){h._hjSettings={hjid:3456789,hjsv:6};})(window);
      _linkedin_partner_id = "1234567";
    </script>`;
    expect(detectTags(html).map((t) => t.kind).sort()).toEqual(['clarity', 'hotjar', 'linkedin', 'meta', 'tiktok']);
  });

  it('ignores look-alike words', () => {
    expect(detectTags('<p>G-STRUCTURES and GTM-</p>')).toEqual([]);
  });
});
