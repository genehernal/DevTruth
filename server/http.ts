import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import type { Hop, HttpData } from '../shared/types.js';
import { assertHostAllowed, safeLookup } from './guard.js';

const MAX_HOPS = 8;
const MAX_HTML = 1_500_000;
const UA = 'Mozilla/5.0 (compatible; DevTruth/1.0; site inspector)';

interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  truncated: boolean;
  ttfbMs: number;
  totalMs: number;
}

/** One request. The body is read only for a non-redirect HTML response. */
function once(url: URL, timeoutMs: number): Promise<RawResponse> {
  assertHostAllowed(url.hostname);
  const lib = url.protocol === 'https:' ? https : http;
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const req = lib.request(
      url,
      {
        method: 'GET',
        lookup: safeLookup,
        // Certificate problems are reported by the TLS check; the page is still fetched
        rejectUnauthorized: false,
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'Accept-Encoding': 'gzip, deflate, br',
          'Accept-Language': 'en',
        },
        timeout: timeoutMs,
      } as https.RequestOptions,
      (res) => {
        const ttfbMs = performance.now() - started;
        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        const status = res.statusCode ?? 0;
        const type = String(res.headers['content-type'] ?? '');
        const readBody = !(status >= 300 && status < 400) && (type.includes('html') || type === '');
        if (!readBody) {
          res.resume();
          res.once('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.alloc(0), truncated, ttfbMs, totalMs: performance.now() - started }));
          return;
        }
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > MAX_HTML) {
            truncated = true;
            res.destroy();
            return;
          }
          chunks.push(c);
        });
        const done = () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks), truncated, ttfbMs, totalMs: performance.now() - started });
        res.once('end', done);
        res.once('close', done);
        res.once('error', reject);
      },
    );
    req.once('timeout', () => req.destroy(new Error(`${url.host} took longer than ${timeoutMs / 1000} s to answer.`)));
    req.once('error', reject);
    req.end();
  });
}

function decode(body: Buffer, encoding: string | undefined): string {
  try {
    if (encoding === 'br') return zlib.brotliDecompressSync(body).toString('utf8');
    if (encoding === 'gzip') return zlib.gunzipSync(body, { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString('utf8');
    if (encoding === 'deflate') return zlib.inflateSync(body).toString('utf8');
  } catch {
    // A body cut off at MAX_HTML can't always be fully decompressed; use what decodes
    return '';
  }
  return body.toString('utf8');
}

// Node reads header bytes as latin1; servers that send UTF-8 (emoji and the like) need re-decoding
function utf8(value: string): string {
  return /[^\x00-\x7f]/.test(value) ? Buffer.from(value, 'latin1').toString('utf8') : value;
}

function flatten(headers: http.IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) if (v !== undefined) out[k] = utf8(Array.isArray(v) ? v.join(', ') : v);
  return out;
}

/** Follow redirects from `start`, then read the final page (HTML only). */
export async function fetchChain(start: URL, timeoutMs = 6000): Promise<{ data: HttpData; html: string }> {
  const hops: Hop[] = [];
  let url = start;
  for (let i = 0; i <= MAX_HOPS; i++) {
    let res: RawResponse;
    try {
      res = await once(url, timeoutMs);
    } catch (e) {
      // Keep the error code so it can be explained; note which hop broke
      if (hops.length && e instanceof Error) Object.assign(e, { redirectedTo: url.href });
      throw e;
    }
    const location = res.headers.location ?? null;
    hops.push({ url: url.href, status: res.status, location, ms: Math.round(res.ttfbMs) });
    if (res.status >= 300 && res.status < 400 && location) {
      const next = new URL(location, url);
      if (next.protocol !== 'http:' && next.protocol !== 'https:') throw new Error(`Redirects to an unsupported address: ${next.href}`);
      url = next;
      continue;
    }

    const encoding = res.headers['content-encoding'] ?? null;
    const html = res.body.length ? decode(res.body, encoding ?? undefined) : '';
    return {
      html,
      data: {
        hops,
        finalUrl: url.href,
        status: res.status,
        ttfbMs: Math.round(res.ttfbMs),
        headers: flatten(res.headers),
        contentType: res.headers['content-type'] ?? null,
        encoding,
        transferBytes: res.body.length,
        htmlBytes: Buffer.byteLength(html),
        truncated: res.truncated,
      },
    };
  }
  throw new Error(`More than ${MAX_HOPS} redirects. The site may be stuck in a redirect loop.`);
}
