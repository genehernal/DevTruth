import type { IncomingMessage, ServerResponse } from 'node:http';
import { inspect } from '../server/inspect.js';

// Best-effort limit per server instance: enough to stop someone looping the endpoint
const WINDOW_MS = 60_000;
const LIMIT = 15;
const hits = new Map<string, number[]>();

function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > LIMIT;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') return send(res, 405, { error: 'Use GET.' });
  const target = new URL(req.url ?? '/', 'http://localhost').searchParams.get('url') ?? '';
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
  if (limited(ip)) return send(res, 429, { error: 'Too many inspections in a minute. Wait a moment and try again.' });

  try {
    const report = await inspect(target);
    send(res, 'error' in report ? 400 : 200, report);
  } catch (e) {
    send(res, 500, { error: (e as Error).message || 'The inspection failed.' });
  }
}
