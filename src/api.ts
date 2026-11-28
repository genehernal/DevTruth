import type { Report } from '../shared/types';

export async function inspectSite(target: string, signal: AbortSignal): Promise<Report> {
  const res = await fetch(`/api/inspect?url=${encodeURIComponent(target)}`, { signal });
  let body: (Report & { error?: undefined }) | { error: string };
  try {
    body = await res.json();
  } catch {
    if (res.status === 504) throw new Error('The inspection ran out of time. The site may be very slow or blocking automated requests.');
    throw new Error(`The inspector answered with HTTP ${res.status}.`);
  }
  if (body.error !== undefined) throw new Error(body.error);
  return body as Report;
}
