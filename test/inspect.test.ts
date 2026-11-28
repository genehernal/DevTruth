import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import handler from '../api/inspect';
import { inspect } from '../server/inspect';
import type { Report } from '../shared/types';

const PAGE = `<!doctype html><html><head>
<link rel="stylesheet" href="/wp-content/themes/Avada/style.css">
<script type="text/plain" data-privacy-src="https://www.googletagmanager.com/gtag/js?id=G-7XK2M4QP9R"></script>
</head><body>hello</body></html>`;

let server: http.Server;
let base: string;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/') return res.writeHead(301, { Location: '/start' }).end();
    if (req.url === '/start') return res.writeHead(302, { Location: `${base}/home` }).end();
    if (req.url === '/loop') return res.writeHead(302, { Location: '/loop' }).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'X-Powered-By': 'PHP/8.1.2' }).end(PAGE);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => server.close());
afterEach(() => {
  delete process.env.DEVTRUTH_ALLOW_PRIVATE;
});

describe('inspect against a local server', () => {
  it('follows the redirects and reads the final page', async () => {
    process.env.DEVTRUTH_ALLOW_PRIVATE = '1';
    const r = (await inspect(`${base}/`)) as Report;
    expect(r.http.ok).toBe(true);
    if (!r.http.ok) return;
    expect(r.http.data.hops.map((h) => h.status)).toEqual([301, 302, 200]);
    expect(r.http.data.finalUrl).toBe(`${base}/home`);
    expect(r.tags).toEqual([{ kind: 'ga4', id: 'G-7XK2M4QP9R', state: 'consent' }]);
    expect(r.platform?.platform).toBe('WordPress');
    expect(r.platform?.poweredBy).toBe('PHP/8.1.2');
    expect(r.headers?.checks.find((c) => c.key === 'hsts')?.verdict).toBe('fail');
  });

  it('gives up on a redirect loop', async () => {
    process.env.DEVTRUTH_ALLOW_PRIVATE = '1';
    const r = (await inspect(`${base}/loop`)) as Report;
    expect(r.http.ok).toBe(false);
    if (!r.http.ok) expect(r.http.error).toMatch(/redirect loop/);
  });
});

describe('private addresses', () => {
  it.each(['127.0.0.1', 'http://10.0.0.5/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/'])('refuses %s', async (target) => {
    const r = await inspect(target);
    expect(r).toEqual({ error: expect.stringMatching(/private or reserved/) });
  });
});

function call(method: string, url: string, ip = '203.0.113.7'): Promise<{ status: number; body: { error?: string } }> {
  return new Promise((resolve) => {
    const req = { method, url, headers: { 'x-forwarded-for': ip }, socket: {} } as unknown as http.IncomingMessage;
    let status = 0;
    const res = {
      set statusCode(s: number) {
        status = s;
      },
      setHeader() {},
      end(text: string) {
        resolve({ status, body: JSON.parse(text) });
      },
    } as unknown as http.ServerResponse;
    handler(req, res);
  });
}

describe('api/inspect', () => {
  it('only answers GET', async () => {
    expect((await call('POST', '/api/inspect?url=example.com')).status).toBe(405);
  });

  it('returns 400 with a readable message for a bad address', async () => {
    const res = await call('GET', '/api/inspect?url=not%20a%20site');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/web address/);
  });

  it('rate-limits one client', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 17; i++) statuses.push((await call('GET', '/api/inspect?url=', '198.51.100.99')).status);
    expect(statuses.slice(0, 15).every((s) => s === 400)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});
