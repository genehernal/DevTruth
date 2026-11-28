const REGIONS: Record<string, string> = {
  iad1: 'Washington, D.C.',
  cle1: 'Cleveland',
  pdx1: 'Portland',
  sfo1: 'San Francisco',
  yul1: 'Montréal',
  gru1: 'São Paulo',
  lhr1: 'London',
  cdg1: 'Paris',
  fra1: 'Frankfurt',
  arn1: 'Stockholm',
  dub1: 'Dublin',
  bom1: 'Mumbai',
  sin1: 'Singapore',
  hkg1: 'Hong Kong',
  icn1: 'Seoul',
  hnd1: 'Tokyo',
  kix1: 'Osaka',
  syd1: 'Sydney',
  cpt1: 'Cape Town',
  dxb1: 'Dubai',
};

export function region(code: string | null): string {
  if (!code) return 'Local machine';
  return REGIONS[code] ? `${REGIONS[code]} (${code})` : code;
}

export function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'short',
  });
}

export function day(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function ms(n: number): string {
  return n < 1000 ? `${n} ms` : `${(n / 1000).toFixed(2)} s`;
}

/** Short, stable reference for a report so it can be quoted in a ticket or email */
export function reportNo(host: string, checkedAt: string): string {
  let h = 2166136261;
  for (const ch of host + checkedAt) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const date = checkedAt.slice(0, 10).replace(/-/g, '');
  return `DT-${date}-${(h >>> 0).toString(16).slice(0, 4).toUpperCase()}`;
}
