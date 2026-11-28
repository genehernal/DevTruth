import type { ReactNode } from 'react';
import type { Verdict } from '../shared/types';
import { ms } from './format';

const STAMP: Record<Verdict, string> = { pass: 'Pass', warn: 'Warn', fail: 'Fail', info: 'Note' };

export function Stamp({ v, children }: { v: Verdict; children?: ReactNode }) {
  return <span className={`stamp stamp--${v}`}>{children ?? STAMP[v]}</span>;
}

export function Section({ id, n, title, took, children }: { id: string; n: number; title: string; took?: number; children: ReactNode }) {
  return (
    <section className="sec" id={id} aria-labelledby={`${id}-h`}>
      <header className="sec__head">
        <h2 id={`${id}-h`}>
          <span className="sec__n">{n}</span>
          {title}
        </h2>
        {took !== undefined && <span className="sec__took">{ms(took)}</span>}
      </header>
      {children}
    </section>
  );
}

export function Facts({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="facts">
      {rows.map(([k, v]) => (
        <div className="facts__row" key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Table({ head, rows, className }: { head: string[]; rows: ReactNode[][]; className?: string }) {
  return (
    <table className={`tbl ${className ?? ''}`}>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((cell, j) => (
              <td key={j} data-label={head[j]}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const None = ({ children = 'none' }: { children?: ReactNode }) => <span className="none">{children}</span>;

export const Mono = ({ children }: { children: ReactNode }) => <code className="mono">{children}</code>;

export function Failed({ error, note }: { error: string; note?: boolean }) {
  return <p className={note ? 'failed failed--note' : 'failed'}>{error}</p>;
}
