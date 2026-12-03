import { useSearchParams } from 'react-router-dom';
import { addDaysYmd, todayYmd } from '../format';
import { useMeta } from '../state';

export type Scope = 'own' | 'team' | 'structure';
export interface PeriodState {
  from: string;
  to: string;
  preset: '7' | 'month' | '90' | 'custom';
  person_id: string;
  scope: Scope | '';
  /** Altfeld (Kompatibilität mit bestehenden Seiten) */
  team_id: string;
  owner_id: string;
}

/** Zeitraum- und Personenfilter, im URL gespeichert (teilbar, Zurück-Taste funktioniert). */
export function usePeriod(defaultScope: Scope | '' = '', defaultPreset: PeriodState['preset'] = 'month'): [PeriodState, (p: Partial<PeriodState>) => void] {
  const [sp, setSp] = useSearchParams();
  const today = todayYmd();
  const preset = (sp.get('preset') as PeriodState['preset']) ?? defaultPreset;
  const to = preset === 'custom' ? (sp.get('to') ?? today) : today;
  const from = preset === 'custom' ? (sp.get('from') ?? today.slice(0, 8) + '01') : preset === '7' ? addDaysYmd(today, -6) : preset === '90' ? addDaysYmd(today, -89) : today.slice(0, 8) + '01';
  const state: PeriodState = {
    from,
    to,
    preset,
    person_id: sp.get('person_id') ?? '',
    scope: (sp.get('scope') as Scope) ?? defaultScope,
    team_id: sp.get('team_id') ?? '',
    owner_id: sp.get('owner_id') ?? '',
  };
  const update = (p: Partial<PeriodState>) => {
    const next = { ...state, ...p };
    const n = new URLSearchParams();
    if (next.preset !== defaultPreset) n.set('preset', next.preset);
    if (next.preset === 'custom') (n.set('from', next.from), n.set('to', next.to));
    if (next.person_id) n.set('person_id', next.person_id);
    if (next.scope && next.scope !== defaultScope) n.set('scope', next.scope);
    if (next.team_id) n.set('team_id', next.team_id);
    if (next.owner_id) n.set('owner_id', next.owner_id);
    setSp(n, { replace: true });
  };
  return [state, update];
}

export const periodQs = (p: Partial<PeriodState> & { from: string; to: string }) => {
  const s = new URLSearchParams({ from: p.from, to: p.to });
  if (p.person_id) s.set('person_id', p.person_id);
  if (p.scope) s.set('scope', p.scope);
  if (p.team_id) s.set('team_id', p.team_id);
  if (p.owner_id) s.set('owner_id', p.owner_id);
  return s.toString();
};

export const SCOPE_LABELS: Record<Scope, string> = { own: 'Eigene Leistung', team: 'Direktes Team', structure: 'Gesamte Unterstruktur' };

export function PeriodFilter({ value, onChange, showScope = true, with90 = false }: { value: PeriodState; onChange: (p: Partial<PeriodState>) => void; showScope?: boolean; with90?: boolean }) {
  const meta = useMeta();
  const leader = meta.user.role !== 'partner';
  const people = meta.users.filter((u) => u.active && (u.id === meta.user.id || meta.user.role === 'admin' || meta.user.downlineIds.includes(u.id)));
  return (
    <div className="filterbar" role="group" aria-label="Filter">
      <div className="field">
        <span className="small muted" id="period-label" style={{ fontWeight: 560 }}>Zeitraum</span>
        <div className="segmented" role="group" aria-labelledby="period-label">
          <button type="button" aria-pressed={value.preset === '7'} onClick={() => onChange({ preset: '7' })}>Letzte 7 Tage</button>
          <button type="button" aria-pressed={value.preset === 'month'} onClick={() => onChange({ preset: 'month' })}>Laufender Monat</button>
          {with90 && <button type="button" aria-pressed={value.preset === '90'} onClick={() => onChange({ preset: '90' })}>Letzte 90 Tage</button>}
          <button type="button" aria-pressed={value.preset === 'custom'} onClick={() => onChange({ preset: 'custom' })}>Benutzerdefiniert</button>
        </div>
      </div>
      {value.preset === 'custom' && (
        <>
          <div className="field">
            <label htmlFor="pf-from">Von</label>
            <input id="pf-from" className="input" type="date" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ from: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="pf-to">Bis</label>
            <input id="pf-to" className="input" type="date" value={value.to} min={value.from} onChange={(e) => e.target.value && onChange({ to: e.target.value })} />
          </div>
        </>
      )}
      {showScope && leader && (
        <>
          {people.length > 1 && (
            <div className="field">
              <label htmlFor="pf-person">Person</label>
              <select id="pf-person" className="select" value={value.person_id} onChange={(e) => onChange({ person_id: e.target.value })}>
                <option value="">{meta.user.name} (ich)</option>
                {people.filter((u) => u.id !== meta.user.id).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
          )}
          <div className="field">
            <span className="small muted" id="scope-label" style={{ fontWeight: 560 }}>Bereich</span>
            <div className="segmented" role="group" aria-labelledby="scope-label">
              {(Object.keys(SCOPE_LABELS) as Scope[]).map((s) => (
                <button key={s} type="button" aria-pressed={(value.scope || 'structure') === s} onClick={() => onChange({ scope: s })}>{SCOPE_LABELS[s]}</button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
