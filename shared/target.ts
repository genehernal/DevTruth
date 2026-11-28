/**
 * Turn what someone typed ("example.com", "http://www.example.com/shop?x=1")
 * into a URL to inspect, or explain why it can't be used.
 */
export function parseTarget(input: string, opts: { anyPort?: boolean } = {}): { url: URL } | { error: string } {
  let raw = input.trim();
  if (!raw) return { error: 'Type a domain or a URL.' };
  if (raw.length > 2000) return { error: 'That address is too long.' };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { error: "That doesn't look like a web address." };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { error: 'Only http and https addresses can be inspected.' };
  if (url.username || url.password) return { error: 'Addresses with a username or password are not inspected.' };
  if (url.port && !opts.anyPort && url.port !== '80' && url.port !== '443') return { error: 'Only the standard web ports (80 and 443) are inspected.' };

  const host = url.hostname.replace(/\.$/, '');
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[');
  if (!isIp && !/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i.test(host)) {
    return { error: "That doesn't look like a public domain name." };
  }
  url.hash = '';
  return { url };
}
