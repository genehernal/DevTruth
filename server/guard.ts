/**
 * SSRF protection. The inspector makes requests on behalf of whoever uses the
 * site, so it must never be pointed at private networks or cloud metadata
 * endpoints (169.254.169.254 and friends). Every connection resolves its host
 * through safeLookup, which checks the address at connect time; that also
 * covers redirects and DNS answers that change between checks.
 */
import dns from 'node:dns';
import net from 'node:net';
import type { LookupAddress, LookupOptions } from 'node:dns';

/** Tests and local development can allow 127.0.0.1 with DEVTRUTH_ALLOW_PRIVATE=1 */
export const allowPrivate = () => process.env.DEVTRUTH_ALLOW_PRIVATE === '1';

function v4ToInt(ip: string): number {
  return ip.split('.').reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;
}

const V4_BLOCKED: Array<[string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

function v4Public(ip: string): boolean {
  const n = v4ToInt(ip);
  return !V4_BLOCKED.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (n & mask) === (v4ToInt(base) & mask);
  });
}

function v6Public(ip: string): boolean {
  const a = ip.toLowerCase();
  if (a === '::' || a === '::1') return false;
  // IPv4-mapped (::ffff:1.2.3.4) and NAT64 (64:ff9b::1.2.3.4) carry an IPv4 address
  const embedded = a.match(/^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
  if (embedded) return v4Public(embedded[1]);
  if (a.startsWith('::ffff:')) return false;
  const first = parseInt(a.split(':')[0] || '0', 16);
  if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((first & 0xff00) === 0xff00) return false; // ff00::/8 multicast
  if (a.startsWith('2001:db8:') || a.startsWith('2001:0db8:')) return false; // documentation
  return true;
}

export function isPublicIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return v4Public(ip);
  if (family === 6) return v6Public(ip);
  return false;
}

export class BlockedError extends Error {}

export function assertPublicIp(ip: string): void {
  if (!allowPrivate() && !isPublicIp(ip)) throw new BlockedError(`${ip} is a private or reserved address, so it isn't inspected.`);
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/** Drop-in replacement for dns.lookup that refuses private addresses. Pass as `lookup` to http/https/tls. */
export function safeLookup(hostname: string, options: LookupOptions, callback: LookupCallback): void {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '');
    const list = addresses as LookupAddress[];
    const bad = list.find((a) => !allowPrivate() && !isPublicIp(a.address));
    if (bad) return callback(new BlockedError(`${hostname} points to ${bad.address}, a private or reserved address, so it isn't inspected.`), '');
    if (list.length === 0) return callback(Object.assign(new Error(`No address found for ${hostname}`), { code: 'ENOTFOUND' }), '');
    if (options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}

/** IP-literal hosts skip DNS lookups entirely, so they are checked here */
export function assertHostAllowed(hostname: string): void {
  const bare = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(bare)) assertPublicIp(bare);
}
