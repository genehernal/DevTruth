export type Verdict = 'pass' | 'warn' | 'fail' | 'info';

export type Check<T> = { ok: true; ms: number; data: T } | { ok: false; ms: number; error: string };

export interface MxRecord {
  exchange: string;
  priority: number;
}

export interface CaaRecord {
  tag: string;
  value: string;
}

export interface DnsData {
  a: string[];
  aaaa: string[];
  cname: string[];
  ns: string[];
  /** The zone the NS records came from (the host itself, or its parent for a subdomain) */
  nsZone: string;
  mx: MxRecord[];
  txt: string[];
  caa: CaaRecord[];
  spf: string | null;
  dmarc: string | null;
  mailDomain: string;
}

export interface TlsData {
  authorized: boolean;
  authError: string | null;
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  daysLeft: number;
  altNames: string[];
  coversHost: boolean;
  protocol: string | null;
  alpn: string | null;
}

export interface Hop {
  url: string;
  status: number;
  location: string | null;
  ms: number;
}

export interface HttpData {
  hops: Hop[];
  finalUrl: string;
  status: number;
  ttfbMs: number;
  headers: Record<string, string>;
  contentType: string | null;
  encoding: string | null;
  /** Size on the wire, and size once decompressed */
  transferBytes: number;
  htmlBytes: number;
  truncated: boolean;
}

export type TagKind = 'ga4' | 'google-tag' | 'gtm' | 'google-ads' | 'ua' | 'meta' | 'tiktok' | 'clarity' | 'hotjar' | 'linkedin';

/** loads: in a normal script; consent: held back until cookie consent; mentioned: only appears in page data */
export type TagState = 'loads' | 'consent' | 'mentioned';

export interface TagFinding {
  kind: TagKind;
  id: string;
  state: TagState;
}

export interface PlatformInfo {
  platform: string | null;
  platformEvidence: string | null;
  theme: string | null;
  plugins: string[];
  framework: string | null;
  hosting: string[];
  server: string | null;
  poweredBy: string | null;
}

export interface HeaderCheck {
  key: string;
  label: string;
  verdict: Verdict;
  value: string | null;
  note: string;
}

export interface HeaderGrade {
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  score: number;
  checks: HeaderCheck[];
}

export interface Report {
  input: string;
  target: string;
  host: string;
  checkedAt: string;
  region: string | null;
  durationMs: number;
  dns: Check<DnsData>;
  /** The host whose certificate was checked: where the page ended up if that was https, otherwise the host entered */
  tlsHost: string;
  tls: Check<TlsData>;
  http: Check<HttpData>;
  tags: TagFinding[];
  platform: PlatformInfo | null;
  headers: HeaderGrade | null;
}

export interface ApiError {
  error: string;
}
