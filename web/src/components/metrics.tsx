import { useNavigate } from 'react-router-dom';
import { fmtNum, fmtPct } from '../format';
import { periodQs, SCOPE_LABELS, type PeriodState, type Scope } from './PeriodFilter';

export const FUNNEL: { key: string; label: string; result?: boolean }[] = [
  { key: 'contacts_new', label: 'Neue Interessenten' },
  { key: 'contacts_contacted', label: 'Kontaktiert' },
  { key: 'appts_booked', label: 'Termine gebucht' },
  { key: 'appts_attended', label: 'Termine wahrgenommen' },
  { key: 'conversations', label: 'Gespräche dokumentiert' },
  { key: 'opps_application', label: 'Anträge eingereicht', result: true },
  { key: 'opps_won', label: 'Abschlüsse (bestätigt)', result: true },
];

export function useDrill(p: { from: string; to: string }) {
  const nav = useNavigate();
  return (key: string, personId?: number | string, scope?: Scope | '') =>
    nav(`/kennzahl/${key}?${periodQs({ from: p.from, to: p.to, person_id: personId ? String(personId) : '', scope: scope || '' })}`);
}

/** Vertriebsaktivitäten im Zeitraum – jede Zahl öffnet ihre Datensätze. Keine Kohorte. */
export function FunnelRow({ values, previous, onOpen }: { values: Record<string, number>; previous?: Record<string, number | null>; onOpen: (key: string) => void }) {
  return (
    <div className="funnel" role="list" aria-label="Vertriebsaktivitäten im Zeitraum">
      {FUNNEL.map((f) => (
        <button key={f.key} role="listitem" className={'funnel-step' + (f.result ? ' result' : '')} onClick={() => onOpen(f.key)} aria-label={`${f.label}: ${values[f.key] ?? 0} – Datensätze anzeigen`}>
          <span className="label">{f.label}</span>
          <span className="value">{fmtNum(values[f.key] ?? 0)}</span>
          {previous && <span className="sub">Vorperiode: {previous[f.key] ?? '–'}</span>}
        </button>
      ))}
    </div>
  );
}

/** Eigene Leistung, direktes Team und gesamte Unterstruktur getrennt nebeneinander. */
export function PerfTable({ perf, personId, period, compact, ownOnly }: { perf: Record<Scope, { values: Record<string, number> }>; personId: number; period: PeriodState | { from: string; to: string }; compact?: boolean; ownOnly?: boolean }) {
  const drill = useDrill(period);
  const cols = compact ? FUNNEL.filter((f) => ['contacts_new', 'appts_attended', 'conversations', 'opps_application', 'opps_won'].includes(f.key)) : FUNNEL;
  return (
    <div className="table-wrap">
      <table className="table perf">
        <thead>
          <tr>
            <th>Bereich</th>
            {cols.map((c) => <th key={c.key} className="num">{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {((ownOnly ? ['own'] : ['own', 'team', 'structure']) as Scope[]).map((s) => (
            <tr key={s} className={s === 'structure' && !ownOnly ? 'total' : ''}>
              <td className="nowrap">{SCOPE_LABELS[s]}</td>
              {cols.map((c) => (
                <td key={c.key} className="num">
                  <button className="numbtn" onClick={() => drill(c.key, personId, s)} aria-label={`${SCOPE_LABELS[s]}, ${c.label}: Datensätze anzeigen`}>
                    {fmtNum(perf[s].values[c.key] ?? 0)}
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface RateView {
  key: string;
  label: string;
  numerator: number;
  denominator: number;
  value: number | null;
  definition: string;
  previous?: { value: number | null };
}

const RATE_KEYS: Record<string, [string, string]> = {
  rate_confirmation: ['appts_booked_confirmed', 'appts_booked'],
  rate_attendance: ['appts_attended', 'appts_due'],
  rate_win: ['opps_won', 'opps_closed'],
};

export function RateTile({ r, onOpen }: { r: RateView; onOpen: (key: string) => void }) {
  const [num, den] = RATE_KEYS[r.key] ?? ['', ''];
  return (
    <div className="rate">
      <div className="top">
        <h3>{r.label}</h3>
        <span className={'value' + (r.value === null ? ' nodata' : '')}>{fmtPct(r.value)}</span>
      </div>
      <div className="bar" aria-hidden><i style={{ width: `${Math.round((r.value ?? 0) * 100)}%` }} /></div>
      <div className="frac">
        <button onClick={() => onOpen(num)}>{fmtNum(r.numerator)}</button> von <button onClick={() => onOpen(den)}>{fmtNum(r.denominator)}</button>
        {r.previous && <span className="muted"> · Vorperiode: {fmtPct(r.previous.value)}</span>}
      </div>
      <div className="def">{r.definition}</div>
    </div>
  );
}

export function HintBadges({ hints }: { hints: { text: string; tone: string }[] }) {
  if (!hints.length) return <span className="small muted">Keine offenen Hinweise</span>;
  return (
    <div className="chips">
      {hints.map((h) => <span key={h.text} className={'badge ' + (h.tone === 'warn' ? 'warn' : 'info')}>{h.text}</span>)}
    </div>
  );
}
