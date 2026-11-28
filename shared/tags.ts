import type { TagFinding, TagKind, TagState } from './types.js';

interface Pattern {
  kind: TagKind | 'by-prefix';
  re: RegExp;
}

// Google IDs share loaders (gtag.js, gtm.js), so the prefix decides the product
function googleKind(id: string): TagKind {
  if (id.startsWith('G-')) return 'ga4';
  if (id.startsWith('GT-')) return 'google-tag';
  if (id.startsWith('GTM-')) return 'gtm';
  if (id.startsWith('AW-')) return 'google-ads';
  return 'ua';
}

const PATTERNS: Pattern[] = [
  { kind: 'by-prefix', re: /\b(G-[A-Z0-9]{8,12}|GT-[A-Z0-9]{6,12}|GTM-[A-Z0-9]{4,10}|AW-\d{8,12}|UA-\d{4,10}-\d{1,4})\b/g },
  { kind: 'meta', re: /fbq\(\s*['"]init['"]\s*,\s*['"](\d{10,20})['"]/g },
  { kind: 'meta', re: /facebook\.com\/tr\?id=(\d{10,20})/g },
  { kind: 'tiktok', re: /ttq\.load\(\s*['"]([A-Z0-9]{15,25})['"]/g },
  { kind: 'clarity', re: /clarity\.ms\/tag\/([a-z0-9]{8,12})/g },
  { kind: 'clarity', re: /["']clarity["']\s*,\s*["']script["']\s*,\s*["']([a-z0-9]{8,12})["']/g },
  { kind: 'hotjar', re: /hjid\s*:\s*(\d{5,10})/g },
  { kind: 'linkedin', re: /_linkedin_partner_id\s*=\s*["']?(\d{5,10})/g },
];

function idsIn(text: string): Array<{ kind: TagKind; id: string }> {
  const out: Array<{ kind: TagKind; id: string }> = [];
  for (const p of PATTERNS) {
    for (const m of text.matchAll(p.re)) {
      const id = m[1];
      // A GA4 ID always has at least one digit; this skips words like "G-STRUCTURES"
      if (p.kind === 'by-prefix' && id.startsWith('G-') && !/\d/.test(id)) continue;
      out.push({ kind: p.kind === 'by-prefix' ? googleKind(id) : p.kind, id });
    }
  }
  return out;
}

/**
 * Consent tools (Cookiebot, CookieYes, Complianz, the Avada theme's privacy
 * mode…) park scripts as type="text/plain" or keep the real URL in a data-
 * attribute until the visitor accepts. Such tags exist but don't run yet.
 */
function isHeldBack(attrs: string): boolean {
  return (
    /\btype\s*=\s*["']?text\/plain/i.test(attrs) ||
    /\bdata-(privacy-src|privacy-script|cookieconsent|cookiecategory|cookie-category|category|cmplz-src|consent)\b/i.test(attrs)
  );
}

const RANK: Record<TagState, number> = { loads: 0, consent: 1, mentioned: 2 };

export function detectTags(html: string): TagFinding[] {
  const found = new Map<string, TagFinding>();
  const add = (kind: TagKind, id: string, state: TagState) => {
    const prev = found.get(id);
    if (!prev || RANK[state] < RANK[prev.state]) found.set(id, { kind, id, state });
  };

  for (const m of html.matchAll(/<(script|noscript)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi)) {
    const [, tag, attrs, body] = m;
    const state: TagState = isHeldBack(attrs) ? 'consent' : tag.toLowerCase() === 'script' ? 'loads' : 'mentioned';
    for (const t of idsIn(attrs + ' ' + body)) add(t.kind, t.id, state);
  }
  // Anything else (JSON settings, data attributes, comments) is only a mention
  for (const t of idsIn(html)) add(t.kind, t.id, 'mentioned');

  return [...found.values()].sort((a, b) => RANK[a.state] - RANK[b.state] || a.kind.localeCompare(b.kind));
}

export const TAG_LABEL: Record<TagKind, string> = {
  ga4: 'Google Analytics 4',
  'google-tag': 'Google tag',
  gtm: 'Google Tag Manager',
  'google-ads': 'Google Ads',
  ua: 'Universal Analytics (retired)',
  meta: 'Meta Pixel',
  tiktok: 'TikTok Pixel',
  clarity: 'Microsoft Clarity',
  hotjar: 'Hotjar',
  linkedin: 'LinkedIn Insight Tag',
};
