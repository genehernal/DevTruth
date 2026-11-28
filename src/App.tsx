import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import type { Report as ReportData } from '../shared/types';
import { inspectSite } from './api';
import Report from './Report';

type State =
  | { kind: 'idle' }
  | { kind: 'loading'; target: string }
  | { kind: 'error'; target: string; message: string }
  | { kind: 'done'; report: ReportData };

const EXAMPLES = ['wordpress.org', 'shopify.com', 'github.com'];
const SOURCE = 'https://github.com/genehernal/DevTruth';

function fromUrl(): string {
  return new URLSearchParams(location.search).get('url') ?? '';
}

export default function App() {
  const [value, setValue] = useState(fromUrl);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const pending = useRef<AbortController | null>(null);

  const run = useCallback(async (raw: string, push = true) => {
    const target = raw.trim();
    if (!target) {
      setState({ kind: 'error', target, message: 'Type a domain or a URL first.' });
      return;
    }
    pending.current?.abort();
    const ctrl = new AbortController();
    pending.current = ctrl;

    if (push) history.pushState(null, '', `?url=${encodeURIComponent(target)}`);
    document.title = `${target} · DevTruth`;
    setState({ kind: 'loading', target });
    try {
      const report = await inspectSite(target, ctrl.signal);
      setState({ kind: 'done', report });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      const message = e instanceof TypeError ? 'Could not reach the inspector. Check your connection and try again.' : (e as Error).message;
      setState({ kind: 'error', target, message });
    }
  }, []);

  useEffect(() => {
    const first = fromUrl();
    if (first) run(first, false);
    const onPop = () => {
      const t = fromUrl();
      setValue(t);
      if (t) run(t, false);
      else {
        pending.current?.abort();
        document.title = 'DevTruth · website inspection report';
        setState({ kind: 'idle' });
      }
    };
    // Collapsed sections would print as one line
    const openAll = () => document.querySelectorAll('details').forEach((d) => (d.open = true));
    window.addEventListener('popstate', onPop);
    window.addEventListener('beforeprint', openAll);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('beforeprint', openAll);
    };
  }, [run]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(value);
  };

  const home = (e: MouseEvent) => {
    e.preventDefault();
    history.pushState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const pick = (site: string) => {
    setValue(site);
    run(site);
  };

  return (
    <div className="page">
      <header className="masthead">
        <a href="/" className="wordmark" onClick={home}>
          DevTruth
        </a>
        <span className="masthead__what">Website inspection report</span>
        <a href={SOURCE} className="masthead__src" target="_blank" rel="noreferrer">
          Source
        </a>
      </header>

      <form className="query" onSubmit={submit} role="search">
        <label htmlFor="target">Domain or URL</label>
        <div className="query__row">
          <input
            id="target"
            name="url"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="example.com"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <button type="submit" disabled={state.kind === 'loading'}>
            {state.kind === 'loading' ? 'Inspecting' : 'Inspect'}
          </button>
        </div>
        <p className="query__hint">
          For example{' '}
          {EXAMPLES.map((s, i) => (
            <span key={s}>
              <button type="button" className="linkish" onClick={() => pick(s)}>
                {s}
              </button>
              {i < EXAMPLES.length - 2 ? ', ' : i === EXAMPLES.length - 2 ? ' or ' : '.'}
            </span>
          ))}
        </p>
      </form>

      <main>
        {state.kind === 'idle' && <Intro />}
        {state.kind === 'loading' && (
          <div className="status" role="status">
            <span className="status__bar" aria-hidden="true" />
            Inspecting <b>{state.target}</b>. This usually takes a few seconds.
          </div>
        )}
        {state.kind === 'error' && (
          <div className="problem" role="alert">
            <p className="problem__title">
              {state.target ? (
                <>
                  Couldn't inspect <code>{state.target}</code>
                </>
              ) : (
                'Nothing to inspect'
              )}
            </p>
            <p>{state.message}</p>
          </div>
        )}
        {state.kind === 'done' && <Report r={state.report} />}
      </main>

      <footer className="foot">
        <p>
          DevTruth started after a client's Google Analytics went quiet for weeks. The tag was on the page the whole time; a cookie banner was
          holding it back. This puts the checks I kept doing by hand on one page.
        </p>
        <p>
          By <a href="https://ghgagajena.vercel.app/">Geneson Gagajena</a>. <a href={SOURCE}>Source on GitHub</a>.
        </p>
      </footer>
    </div>
  );
}

function Intro() {
  return (
    <section className="intro" aria-labelledby="intro-h">
      <h1 id="intro-h">One page with what a website is actually serving.</h1>
      <p>
        Enter a domain and DevTruth reads its public DNS, opens a TLS connection, follows the redirects the way a browser would, and reads the
        HTML that comes back. The report covers:
      </p>
      <table className="tbl tbl--toc">
        <thead>
          <tr>
            <th scope="col">§</th>
            <th scope="col">Section</th>
            <th scope="col">What's in it</th>
          </tr>
        </thead>
        <tbody>
          {[
            ['DNS records', 'A, AAAA, CNAME, NS, CAA and TXT'],
            ['Certificate', 'Issuer, expiry, names covered, TLS version, HTTP/2'],
            ['Redirects and response', 'Every hop with its status and timing, compression, page size'],
            ['Security headers', 'HSTS, CSP, framing, MIME sniffing, referrer and permissions, graded A to F'],
            ['Tracking tags', 'GA4, Google tag, Tag Manager, Google Ads, Meta, TikTok, Clarity, Hotjar, LinkedIn, and whether a cookie banner is holding them back'],
            ['Platform and hosting', 'Shopify, WordPress (theme and plugins), Wix, Webflow, Squarespace; CDN and server'],
            ['Email', 'MX, SPF and DMARC for the mail domain'],
          ].map(([name, what], i) => (
            <tr key={name}>
              <td data-label="§">{i + 1}</td>
              <td data-label="Section">{name}</td>
              <td data-label="What's in it">{what}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">
        It only sees what a first-time visitor's browser receives before any JavaScript runs. Tags added later by a tag manager, pages behind a
        login, and sites that block automated requests won't show everything.
      </p>
    </section>
  );
}
