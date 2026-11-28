import { useState, type ReactNode } from 'react';
import { dmarcPolicy, findings, isIpHost, trustProblem, type Finding } from '../shared/findings';
import { TAG_LABEL } from '../shared/tags';
import type { Report as ReportData, TagState, Verdict } from '../shared/types';
import { bytes, day, ms, region, reportNo, when } from './format';
import { Facts, Failed, Mono, None, Section, Stamp, Table } from './parts';

const SECTIONS: Record<Finding['section'], [string, number]> = {
  dns: ['s-dns', 1],
  tls: ['s-tls', 2],
  http: ['s-http', 3],
  headers: ['s-headers', 4],
  tags: ['s-tags', 5],
  email: ['s-email', 7],
};

export default function Report({ r }: { r: ReportData }) {
  const list = findings(r);
  const count = (v: Verdict) => list.filter((f) => f.verdict === v).length;
  const finalUrl = r.http.ok ? r.http.data.finalUrl : null;

  return (
    <article className="report">
      <header className="report__head">
        <div>
          <p className="eyebrow">Inspection report</p>
          <h1 className="report__host">{r.host}</h1>
        </div>
        <Actions r={r} />
      </header>

      <Facts
        rows={[
          ['Entered', <Mono>{r.input}</Mono>],
          ['Ended up at', finalUrl ? <Mono>{finalUrl}</Mono> : <None>page did not load</None>],
          ['Inspected', when(r.checkedAt)],
          ['Took', ms(r.durationMs)],
          ['Checked from', region(r.region)],
          ['Report no.', <Mono>{reportNo(r.host, r.checkedAt)}</Mono>],
        ]}
      />

      <section className="summary" aria-labelledby="summary-h">
        <h2 id="summary-h">Findings</h2>
        <p className="tally">
          {count('fail')} fail · {count('warn')} warn · {count('pass')} pass
          {count('info') ? ` · ${count('info')} note` : ''}
        </p>
        <ol className="findings">
          {list.map((f, i) => {
            const [id, n] = SECTIONS[f.section];
            return (
              <li key={i}>
                <Stamp v={f.verdict} />
                <span>{f.text}</span>
                <a href={`#${id}`} className="ref" aria-label={`Go to section ${n}`}>
                  §{n}
                </a>
              </li>
            );
          })}
        </ol>
      </section>

      <Dns r={r} />
      <Certificate r={r} />
      <Response r={r} />
      <Headers r={r} />
      <Tags r={r} />
      <Platform r={r} />
      <Email r={r} />

      <p className="report__end">
        End of report. Only public information was read: DNS, the TLS handshake, and the page a first-time visitor receives. Nothing is
        saved; opening the link again runs a fresh inspection.
      </p>
    </article>
  );
}

function Actions({ r }: { r: ReportData }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      prompt('Copy this link:', location.href);
    }
  };
  const download = () => {
    const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `devtruth-${r.host}-${r.checkedAt.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="actions">
      <button type="button" onClick={copy}>
        {copied ? 'Link copied' : 'Copy link'}
      </button>
      <button type="button" onClick={() => window.print()}>
        Print / PDF
      </button>
      <button type="button" onClick={download}>
        JSON
      </button>
    </div>
  );
}

function list(values: string[]) {
  if (!values.length) return <None />;
  return (
    <ul className="values">
      {values.map((v) => (
        <li key={v}>
          <Mono>{v}</Mono>
        </li>
      ))}
    </ul>
  );
}

function Dns({ r }: { r: ReportData }) {
  if (!r.dns.ok)
    return (
      <Section id="s-dns" n={1} title="DNS records" took={r.dns.ms}>
        <Failed error={r.dns.error} note={isIpHost(r.host)} />
      </Section>
    );
  const d = r.dns.data;
  const txt = d.txt.length > 4 ? (
    <details>
      <summary>{d.txt.length} records</summary>
      {list(d.txt)}
    </details>
  ) : (
    list(d.txt)
  );
  return (
    <Section id="s-dns" n={1} title="DNS records" took={r.dns.ms}>
      <Table
        className="tbl--kv"
        head={['Type', 'Value']}
        rows={[
          ['A', list(d.a)],
          ['AAAA', list(d.aaaa)],
          ['CNAME', list(d.cname)],
          [
            'NS',
            <>
              {list(d.ns)}
              {d.nsZone !== r.host && d.ns.length > 0 && <span className="aside">from the zone {d.nsZone}</span>}
            </>,
          ],
          ['CAA', d.caa.length ? list(d.caa.map((c) => `${c.tag} ${c.value}`)) : <None>none, so any CA may issue</None>],
          ['TXT', txt],
        ]}
      />
    </Section>
  );
}

function Certificate({ r }: { r: ReportData }) {
  const title = r.tlsHost === r.host ? 'Certificate' : `Certificate for ${r.tlsHost}`;
  if (!r.tls.ok)
    return (
      <Section id="s-tls" n={2} title={title} took={r.tls.ms}>
        <Failed error={r.tls.error} />
      </Section>
    );
  const t = r.tls.data;
  const left = t.daysLeft < 0 ? <Stamp v="fail">expired</Stamp> : <Stamp v={t.daysLeft < 14 ? 'fail' : t.daysLeft < 30 ? 'warn' : 'pass'}>{t.daysLeft} days left</Stamp>;
  const names = t.altNames.length > 6 ? (
    <details>
      <summary>{t.altNames.length} names</summary>
      {list(t.altNames)}
    </details>
  ) : (
    list(t.altNames)
  );
  return (
    <Section id="s-tls" n={2} title={title} took={r.tls.ms}>
      <Facts
        rows={[
          ['Issued to', <Mono>{t.subject || '(no common name)'}</Mono>],
          ['Issued by', t.issuer || <None>unknown</None>],
          ['Valid', <>{day(t.validFrom)} to {day(t.validTo)} {left}</>],
          [
            'Trusted',
            t.authorized ? (
              'Yes, by the standard public roots'
            ) : (
              <>
                <Stamp v="fail">No</Stamp> {trustProblem(t.authError)}
                <span className="aside">
                  <Mono>{t.authError}</Mono>
                </span>
              </>
            ),
          ],
          ['Covers this host', t.coversHost ? 'Yes' : <Stamp v="fail">No</Stamp>],
          ['Names on it', names],
          ['Protocol', t.protocol ?? <None>unknown</None>],
          ['HTTP/2', t.alpn === 'h2' ? 'Offered' : <None>not offered</None>],
        ]}
      />
    </Section>
  );
}

function statusVerdict(status: number): Verdict {
  if (status >= 400) return 'fail';
  if (status >= 300) return 'info';
  return 'pass';
}

function Response({ r }: { r: ReportData }) {
  if (!r.http.ok)
    return (
      <Section id="s-http" n={3} title="Redirects and response" took={r.http.ms}>
        <Failed error={r.http.error} />
      </Section>
    );
  const h = r.http.data;
  const headers = Object.entries(h.headers).sort(([a], [b]) => a.localeCompare(b));
  return (
    <Section id="s-http" n={3} title="Redirects and response" took={r.http.ms}>
      <Table
        className="tbl--hops"
        head={['#', 'Status', 'URL', 'Time']}
        rows={h.hops.map((hop, i) => [
          i + 1,
          <Stamp v={statusVerdict(hop.status)}>{hop.status}</Stamp>,
          <Mono>{hop.url}</Mono>,
          ms(hop.ms),
        ])}
      />
      <Facts
        rows={[
          ['Content type', h.contentType ? <Mono>{h.contentType}</Mono> : <None>not sent</None>],
          ['Compression', h.encoding ? <Mono>{h.encoding}</Mono> : <None>none</None>],
          [
            'HTML size',
            h.htmlBytes ? (
              <>
                {bytes(h.htmlBytes)}
                {h.encoding && <span className="aside">{bytes(h.transferBytes)} over the wire</span>}
                {h.truncated && <span className="aside">stopped reading at the size limit</span>}
              </>
            ) : (
              <None>no HTML</None>
            ),
          ],
          ['First byte', ms(h.ttfbMs)],
        ]}
      />
      <details className="raw">
        <summary>All response headers ({headers.length})</summary>
        <Table className="tbl--kv tbl--raw" head={['Header', 'Value']} rows={headers.map(([k, v]) => [<Mono>{k}</Mono>, <Mono>{v}</Mono>])} />
      </details>
    </Section>
  );
}

function Headers({ r }: { r: ReportData }) {
  if (!r.headers)
    return (
      <Section id="s-headers" n={4} title="Security headers">
        <Failed error="No response, so there are no headers to grade." />
      </Section>
    );
  const g = r.headers;
  return (
    <Section id="s-headers" n={4} title="Security headers">
      <div className="grade">
        <span className={`grade__letter grade--${g.grade}`}>{g.grade}</span>
        <p>
          Score {g.score} of 100. Each warning costs 10 points and each failure 25. Notes don't count.
        </p>
      </div>
      <Table
        className="tbl--checks"
        head={['Header', 'Result', 'Detail']}
        rows={g.checks.map((c) => [
          c.label,
          <Stamp v={c.verdict} />,
          <>
            {c.note}
            {c.value && (
              <span className="aside">
                <Mono>{c.value}</Mono>
              </span>
            )}
          </>,
        ])}
      />
    </Section>
  );
}

const STATE: Record<TagState, [Verdict, string]> = {
  loads: ['pass', 'Loads'],
  consent: ['warn', 'Waits for consent'],
  mentioned: ['info', 'Referenced only'],
};

function Tags({ r }: { r: ReportData }) {
  return (
    <Section id="s-tags" n={5} title="Tracking tags">
      {!r.http.ok ? (
        <Failed error="The page didn't load, so there was no HTML to read." />
      ) : r.tags.length ? (
        <Table
          className="tbl--tags"
          head={['Tag', 'ID', 'Status']}
          rows={r.tags.map((t) => [TAG_LABEL[t.kind], <Mono>{t.id}</Mono>, <Stamp v={STATE[t.state][0]}>{STATE[t.state][1]}</Stamp>])}
        />
      ) : (
        <p>No tags found in the HTML.</p>
      )}
      <p className="note">
        <b>Waits for consent</b> means the tag is on the page but switched off until the visitor accepts cookies.{' '}
        <b>Referenced only</b> means the ID appears in page data or a noscript fallback, not in a script that runs. Tags that a tag manager
        adds after the page loads can't be seen here; check those in the browser's network tab.
      </p>
    </Section>
  );
}

function Platform({ r }: { r: ReportData }) {
  const p = r.platform;
  return (
    <Section id="s-platform" n={6} title="Platform and hosting">
      {!p ? (
        <Failed error="The page didn't load, so the platform couldn't be read." />
      ) : (
        <Facts
          rows={[
            [
              'Platform',
              p.platform ? (
                <>
                  {p.platform}
                  {p.platformEvidence && <span className="aside">{p.platformEvidence}</span>}
                </>
              ) : (
                <None>not recognised</None>
              ),
            ],
            ...(p.theme ? [['Theme', <Mono>{p.theme}</Mono>] as [string, ReactNode]] : []),
            ...(p.plugins.length ? [['Plugins', list(p.plugins)] as [string, ReactNode]] : []),
            ['Framework', p.framework ?? <None>none detected</None>],
            ['Hosting / CDN', p.hosting.length ? p.hosting.join(', ') : <None>not recognised</None>],
            ['Server', p.server ? <Mono>{p.server}</Mono> : <None>not disclosed</None>],
            ['X-Powered-By', p.poweredBy ? <Mono>{p.poweredBy}</Mono> : <None>not disclosed</None>],
          ]}
        />
      )}
    </Section>
  );
}

function Email({ r }: { r: ReportData }) {
  if (!r.dns.ok)
    return (
      <Section id="s-email" n={7} title="Email">
        {isIpHost(r.host) ? (
          <Failed note error="An IP address was entered, so there is no mail domain to check." />
        ) : (
          <Failed error="No DNS answer, so the mail records couldn't be read." />
        )}
      </Section>
    );
  const d = r.dns.data;
  const policy = d.dmarc ? dmarcPolicy(d.dmarc) : null;
  return (
    <Section id="s-email" n={7} title="Email">
      <Facts
        rows={[
          ['Mail domain', <Mono>{d.mailDomain}</Mono>],
          [
            'MX',
            d.mx.length ? (
              <ul className="values">
                {d.mx.map((m) => (
                  <li key={m.exchange}>
                    <Mono>
                      {m.priority} {m.exchange}
                    </Mono>
                  </li>
                ))}
              </ul>
            ) : (
              <None>none, so this domain doesn't receive mail</None>
            ),
          ],
          ['SPF', d.spf ? <Mono>{d.spf}</Mono> : <None>none</None>],
          [
            'DMARC',
            d.dmarc ? (
              <>
                <Mono>{d.dmarc}</Mono>
                {policy && <span className="aside">policy: {policy}</span>}
              </>
            ) : (
              <None>none</None>
            ),
          ],
        ]}
      />
    </Section>
  );
}
