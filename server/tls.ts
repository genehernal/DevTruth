import net from 'node:net';
import tls from 'node:tls';
import type { TlsData } from '../shared/types.js';
import { assertHostAllowed, safeLookup } from './guard.js';

const DAY = 86_400_000;

function nameOf(entity: tls.Certificate | undefined): string {
  if (!entity) return '';
  const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return pick(entity.O) || pick(entity.CN) || '';
}

/** Does a certificate name (possibly *.example.com) cover the host? */
export function coversHost(names: string[], host: string): boolean {
  const h = host.toLowerCase();
  return names.some((n) => {
    const name = n.toLowerCase();
    if (name === h) return true;
    if (name.startsWith('*.')) {
      const rest = name.slice(2);
      return h.endsWith(`.${rest}`) && h.split('.').length === rest.split('.').length + 1;
    }
    return false;
  });
}

export function checkTls(host: string, port = 443, timeoutMs = 6000): Promise<TlsData> {
  assertHostAllowed(host);
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host,
      port,
      // SNI can't carry an IP address
      ...(net.isIP(host) ? {} : { servername: host }),
      // We want to report on bad certificates, not refuse them
      rejectUnauthorized: false,
      ALPNProtocols: ['h2', 'http/1.1'],
      lookup: safeLookup,
      timeout: timeoutMs,
    });
    const fail = (err: Error) => {
      socket.destroy();
      reject(err);
    };
    socket.once('timeout', () => fail(new Error(`No TLS answer from ${host} within ${timeoutMs / 1000} s.`)));
    socket.once('error', fail);
    socket.once('secureConnect', () => {
      const cert = socket.getPeerCertificate();
      if (!cert || !cert.valid_to) return fail(new Error('The server did not send a certificate.'));
      const altNames = (cert.subjectaltname ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.startsWith('DNS:'))
        .map((s) => s.slice(4));
      const validTo = new Date(cert.valid_to);
      const data: TlsData = {
        authorized: socket.authorized,
        authError: socket.authorizationError ? String(socket.authorizationError) : null,
        subject: (Array.isArray(cert.subject?.CN) ? cert.subject.CN[0] : cert.subject?.CN) ?? '',
        issuer: nameOf(cert.issuer),
        validFrom: new Date(cert.valid_from).toISOString(),
        validTo: validTo.toISOString(),
        daysLeft: Math.floor((validTo.getTime() - Date.now()) / DAY),
        altNames,
        coversHost: coversHost(altNames.length ? altNames : [String(cert.subject?.CN ?? '')], host),
        protocol: socket.getProtocol(),
        alpn: socket.alpnProtocol || null,
      };
      socket.end();
      resolve(data);
    });
  });
}
