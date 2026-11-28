import type { PlatformInfo } from './types.js';

const has = (h: Record<string, string>, k: string) => k in h;

export function detectPlatform(headers: Record<string, string>, html: string): PlatformInfo {
  const info: PlatformInfo = {
    platform: null,
    platformEvidence: null,
    theme: null,
    plugins: [],
    framework: null,
    hosting: [],
    server: headers['server'] ?? null,
    poweredBy: headers['x-powered-by'] ?? null,
  };
  const set = (platform: string, evidence: string) => {
    if (!info.platform) Object.assign(info, { platform, platformEvidence: evidence });
  };

  if (has(headers, 'x-shopid') || has(headers, 'x-shopify-stage')) set('Shopify', 'Shopify response headers');
  else if (html.includes('cdn.shopify.com')) set('Shopify', 'assets on cdn.shopify.com');
  if (has(headers, 'x-wix-request-id')) set('Wix', 'Wix response headers');
  else if (html.includes('static.wixstatic.com')) set('Wix', 'assets on static.wixstatic.com');
  if (/\/wp-(content|includes)\//.test(html)) set('WordPress', 'paths under /wp-content/');
  else if ((headers['link'] ?? '').includes('api.w.org')) set('WordPress', 'WordPress REST API link header');
  if (/data-wf-(site|page)=/.test(html)) set('Webflow', 'Webflow page attributes');
  if (html.includes('static1.squarespace.com')) set('Squarespace', 'assets on static1.squarespace.com');

  if (info.platform === 'WordPress') {
    info.theme = html.match(/\/wp-content\/themes\/([a-z0-9_-]+)\//i)?.[1] ?? null;
    const plugins = new Set([...html.matchAll(/\/wp-content\/plugins\/([a-z0-9_-]+)\//gi)].map((m) => m[1].toLowerCase()));
    info.plugins = [...plugins].sort().slice(0, 12);
  }
  if (info.platform === 'Shopify') {
    info.theme = html.match(/Shopify\.theme\s*=\s*\{[^}]*?"name"\s*:\s*"([^"]+)"/)?.[1] ?? null;
  }

  if (html.includes('__NEXT_DATA__') || html.includes('/_next/static/')) info.framework = 'Next.js';
  else if (html.includes('__NUXT__') || html.includes('/_nuxt/')) info.framework = 'Nuxt';
  else if (/<meta[^>]+name=["']generator["'][^>]+content=["']Astro/i.test(html)) info.framework = 'Astro';
  else if (html.includes('ng-version=')) info.framework = 'Angular';

  const server = (headers['server'] ?? '').toLowerCase();
  const hosting = info.hosting;
  if (has(headers, 'cf-ray') || server === 'cloudflare') hosting.push('Cloudflare');
  if (server.includes('akamai') || Object.keys(headers).some((k) => k.startsWith('x-akamai'))) hosting.push('Akamai');
  if (has(headers, 'x-vercel-id') || server === 'vercel') hosting.push('Vercel');
  if (has(headers, 'x-nf-request-id') || server === 'netlify') hosting.push('Netlify');
  if (has(headers, 'x-amz-cf-id')) hosting.push('Amazon CloudFront');
  if ((headers['x-served-by'] ?? '').startsWith('cache-') || has(headers, 'x-fastly-request-id')) hosting.push('Fastly');
  if (server === 'github.com' || has(headers, 'x-github-request-id')) hosting.push('GitHub Pages');
  if (has(headers, 'x-railway-request-id') || server === 'railway-edge') hosting.push('Railway');
  if (server.includes('litespeed')) hosting.push('LiteSpeed server');

  return info;
}
