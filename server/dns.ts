import { Resolver } from 'node:dns/promises';
import type { CaaRecord, DnsData, MxRecord } from '../shared/types.js';

const NO_DATA = new Set(['ENODATA', 'ENOTFOUND', 'NOTFOUND', 'ENOTIMP', 'EREFUSED', 'ESERVFAIL']);

function resolver(): Resolver {
  return new Resolver({ timeout: 2500, tries: 1 });
}

async function soft<T>(p: Promise<T>, empty: T): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (NO_DATA.has((e as NodeJS.ErrnoException).code ?? '')) return empty;
    throw e;
  }
}

/** www.shop.example.com -> shop.example.com -> example.com (stops before the TLD) */
function parents(host: string): string[] {
  const labels = host.split('.');
  const out: string[] = [];
  for (let i = 0; i < labels.length - 1; i++) out.push(labels.slice(i).join('.'));
  return out;
}

async function firstWith<T>(names: string[], fn: (name: string) => Promise<T[]>): Promise<{ name: string; records: T[] }> {
  for (const name of names) {
    const records = await fn(name);
    if (records.length) return { name, records };
  }
  return { name: names[names.length - 1] ?? '', records: [] };
}

export async function lookupDns(host: string): Promise<DnsData> {
  const r = resolver();
  const [a, aaaa, cname, txtChunks, caa] = await Promise.all([
    soft(r.resolve4(host), [] as string[]),
    soft(r.resolve6(host), [] as string[]),
    soft(r.resolveCname(host), [] as string[]),
    soft(r.resolveTxt(host), [] as string[][]),
    soft(r.resolveCaa(host) as unknown as Promise<Array<Record<string, unknown>>>, []),
  ]);
  if (!a.length && !aaaa.length && !cname.length) {
    const err = new Error(`${host} has no A, AAAA or CNAME record, so browsers can't reach it.`);
    throw Object.assign(err, { code: 'ENOTFOUND' });
  }

  // NS and mail records live on the zone, which for a subdomain is usually a parent
  const zones = parents(host.replace(/^www\./, ''));
  const ns = await firstWith(zones, (name) => soft(r.resolveNs(name), [] as string[]));
  const mx = await firstWith(zones, (name) => soft(r.resolveMx(name), [] as MxRecord[]));
  const mailDomain = mx.records.length ? mx.name : zones[0] ?? host;
  const [mailTxt, dmarcTxt] = await Promise.all([
    soft(r.resolveTxt(mailDomain), [] as string[][]),
    soft(r.resolveTxt(`_dmarc.${mailDomain}`), [] as string[][]),
  ]);

  const join = (chunks: string[][]) => chunks.map((c) => c.join(''));
  const spf = join(mailTxt).find((t) => t.toLowerCase().startsWith('v=spf1')) ?? null;
  const dmarc = join(dmarcTxt).find((t) => t.toUpperCase().startsWith('V=DMARC1')) ?? null;

  return {
    a,
    aaaa,
    cname,
    ns: ns.records.sort(),
    nsZone: ns.name,
    mx: mx.records.sort((x, y) => x.priority - y.priority),
    txt: join(txtChunks),
    caa: caa
      .map((c) => {
        const tag = ['issue', 'issuewild', 'iodef'].find((k) => k in c) ?? 'other';
        return { tag, value: String(c[tag] ?? '') } as CaaRecord;
      })
      .filter((c) => c.tag !== 'other'),
    spf,
    dmarc,
    mailDomain,
  };
}
