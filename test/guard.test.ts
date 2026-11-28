import { describe, expect, it } from 'vitest';
import { isPublicIp } from '../server/guard';
import { coversHost } from '../server/tls';

describe('isPublicIp', () => {
  it.each(['8.8.8.8', '1.1.1.1', '151.101.1.69', '2606:4700::1111'])('allows %s', (ip) => {
    expect(isPublicIp(ip)).toBe(true);
  });

  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::',
    'fe80::1',
    'fd00::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '2001:db8::1',
    'not-an-ip',
  ])('blocks %s', (ip) => {
    expect(isPublicIp(ip)).toBe(false);
  });

  it('does not over-block the edges of private ranges', () => {
    expect(isPublicIp('172.15.255.255')).toBe(true);
    expect(isPublicIp('172.32.0.1')).toBe(true);
    expect(isPublicIp('11.0.0.1')).toBe(true);
  });
});

describe('coversHost', () => {
  it('matches exact names case-insensitively', () => {
    expect(coversHost(['Example.com'], 'example.com')).toBe(true);
  });

  it('lets a wildcard cover exactly one label', () => {
    expect(coversHost(['*.example.com'], 'www.example.com')).toBe(true);
    expect(coversHost(['*.example.com'], 'example.com')).toBe(false);
    expect(coversHost(['*.example.com'], 'a.b.example.com')).toBe(false);
  });

  it('rejects other names', () => {
    expect(coversHost(['example.net', 'www.example.net'], 'example.com')).toBe(false);
  });
});
