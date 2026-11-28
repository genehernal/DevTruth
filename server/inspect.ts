import net from 'node:net';
import { detectPlatform } from '../shared/platform.js';
import { gradeHeaders } from '../shared/headers.js';
import { detectTags } from '../shared/tags.js';
import { parseTarget } from '../shared/target.js';
import type { Check, Report } from '../shared/types.js';
import { lookupDns } from './dns.js';
import { BlockedError, allowPrivate, assertHostAllowed } from './guard.js';
import { fetchChain } from './http.js';
import { checkTls } from './tls.js';

// Every check has to finish inside this, so one slow server can't hold the whole report
const CHECK_BUDGET_MS = 9000;

function withBudget<T>(p: Promise<T>, what: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`${what} took longer than ${CHECK_BUDGET_MS / 1000} s.`), { code: 'ETIMEDOUT' })), CHECK_BUDGET_MS);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

async function timed<T>(what: string, fn: () => Promise<T>): Promise<Check<T> & { blocked?: string }> {
  const start = performance.now();
  try {
    const data = await withBudget(fn(), what);
    return { ok: true, ms: Math.round(performance.now() - start), data };
  } catch (e) {
    const ms = Math.round(performance.now() - start);
    if (e instanceof BlockedError) return { ok: false, ms, error: e.message, blocked: e.message };
    return { ok: false, ms, error: readable(e) };
  }
}

function readable(e: unknown): string {
  const err = e as NodeJS.ErrnoException & { hostname?: string; redirectedTo?: string };
  const text = explain(err);
  return err?.redirectedTo ? `After redirecting to ${err.redirectedTo}: ${text}` : text;
}

function explain(err: NodeJS.ErrnoException & { hostname?: string }): string {
  switch (err?.code) {
    case 'ENOTFOUND':
      return err.hostname ? `${err.hostname} doesn't resolve to an address.` : err.message;
    case 'ECONNREFUSED':
      return 'The server refused the connection.';
    case 'ECONNRESET':
      return 'The server closed the connection without answering.';
    case 'ETIMEDOUT':
      return err.message || 'The server did not answer in time.';
    case 'EPROTO':
    case 'ERR_SSL_WRONG_VERSION_NUMBER':
    case 'ERR_SSL_PACKET_LENGTH_TOO_LONG':
      return 'Port 443 is open but the server there does not speak HTTPS.';
    case 'EHOSTUNREACH':
    case 'ENETUNREACH':
      return 'The server is unreachable from here.';
    default:
      return err?.message || 'Unknown error.';
  }
}

export async function inspect(input: string): Promise<Report | { error: string }> {
  // Local testing runs against servers on high ports; the public deployment only takes 80 and 443
  const parsed = parseTarget(input, { anyPort: allowPrivate() });
  if ('error' in parsed) return parsed;
  const url = parsed.url;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  try {
    assertHostAllowed(host);
  } catch (e) {
    return { error: (e as Error).message };
  }

  const started = performance.now();
  const isIp = net.isIP(host) !== 0;
  const [dns, page, tls] = await Promise.all([
    isIp
      ? Promise.resolve<Check<never>>({ ok: false, ms: 0, error: 'An IP address was entered, so there are no DNS records to read.' })
      : timed('The DNS lookup', () => lookupDns(host)),
    timed('Loading the page', () => fetchChain(url)),
    // Port 443 is checked even for an http:// address: whether HTTPS exists at all is part of the answer
    timed('The TLS handshake', () => checkTls(host, url.protocol === 'https:' && url.port ? Number(url.port) : 443)),
  ]);
  if (page.blocked) return { error: page.blocked };

  // If the page settled on a different https host (example.com -> www.example.com), that's the certificate visitors see
  let tlsHost = host;
  let cert = tls;
  if (page.ok) {
    const end = new URL(page.data.data.finalUrl);
    const endHost = end.hostname.replace(/^\[|\]$/g, '');
    if (end.protocol === 'https:' && (endHost !== host || (end.port && end.port !== url.port))) {
      tlsHost = endHost;
      cert = await timed('The TLS handshake', () => checkTls(endHost, end.port ? Number(end.port) : 443));
    }
  }

  const html = page.ok ? page.data.html : '';
  const res = page.ok ? page.data.data : null;
  return {
    input,
    target: url.href,
    host,
    checkedAt: new Date().toISOString(),
    region: process.env.VERCEL_REGION ?? null,
    durationMs: Math.round(performance.now() - started),
    dns: strip(dns),
    tlsHost,
    tls: strip(cert),
    http: page.ok ? { ok: true, ms: page.ms, data: page.data.data } : { ok: false, ms: page.ms, error: page.error },
    tags: html ? detectTags(html) : [],
    platform: res ? detectPlatform(res.headers, html) : null,
    headers: res ? gradeHeaders(res.headers, res.finalUrl.startsWith('https:')) : null,
  };
}

function strip<T>(c: Check<T> & { blocked?: string }): Check<T> {
  const { blocked: _, ...rest } = c;
  return rest as Check<T>;
}
