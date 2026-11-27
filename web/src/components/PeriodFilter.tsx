import { useSearchParams } from 'react-router-dom';
import { addDaysYmd, todayYmd } from '../format';
import { useMeta } from '../state';

export interface PeriodState {
  from: string;
  to: string;
  team_id: string;
  owner_id: string;
  preset: '7' | '30' | 'custom';
}

/** Zeitraum- und Bereichsfilter, im URL gespeichert (teilbar, Zurück-Taste funktioniert). */
export function usePeriod(): [PeriodState, (p: Partial<PeriodState>) => void] {
  const [sp, setSp] = useSearchParams();
  const today = todayYmd();
  const preset = (sp.get('preset') as PeriodState['preset']) ?? '30';
  const to = preset === 'custom' ? (sp.get('to') ?? today) : today;
  const from = preset === 'custom' ? (sp.get('from') ?? addDaysYmd(today, -29)) : addDaysYmd(today, preset === '7' ? -6 : -29);
  const state: PeriodState = { from, to, preset, team_id: sp.get('team_id') ?? '', owner_id: sp.get('owner_id') ?? '' };
  const update = (p: Partial<PeriodState>) => {
    const next = { ...state, ...p };
    const n = new URLSearchParams();
    if (next.preset !== '30') n.set('preset', next.preset);
    if (next.preset === 'custom') (n.set('from', next.from), n.set('to', next.to));
    if (next.team_id) n.set('team_id', next.team_id);
    if (next.owner_id) n.set('owner_id', next.owner_id);
    setSp(n, { replace: true });
  };
  return [state, update];
}

export const periodQs = (p: PeriodState) => {
  const s = new URLSearchParams({ from: p.from, to: p.to });
  if (p.team_id) s.set('team_id', p.team_id);
  if (p.owner_id) s.set('owner_id', p.owner_id);
  return s.toString();
};

export function PeriodFilter({ value, onChange, showOwner = true }: { value: PeriodState; onChange: (p: Partial<PeriodState>) => void; showOwner?: boolean }) {
  const meta = useMeta();
  const multiTeam = meta.teams.length > 1 || meta.user.role === 'admin';
  const multiUser = meta.users.length > 1;
  const users = meta.users.filter((u) => u.active && (!value.team_id || u.team_id === Number(value.team_id)));
  return (
    <div className="filterbar" role="group" aria-label="Filter">
      <div className="field">
        <span className="small muted" id="period-label" style={{ fontWeight: 560 }}>Zeitraum</span>
        <div className="segmented" role="group" aria-labelledby="period-label">
          <button type="button" aria-pressed={value.preset === '7'} onClick={() => onChange({ preset: '7' })}>Letzte 7 Tage</button>
          <button type="button" aria-pressed={value.preset === '30'} onClick={() => onChange({ preset: '30' })}>Letzte 30 Tage</button>
          <button type="button" aria-pressed={value.preset === 'custom'} onClick={() => onChange({ preset: 'custom' })}>Frei wählen</button>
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
      {multiTeam && meta.teams.length > 0 && (
        <div className="field">
          <label htmlFor="pf-team">Team</label>
          <select id="pf-team" className="select" value={value.team_id} onChange={(e) => onChange({ team_id: e.target.value, owner_id: '' })}>
            <option value="">Alle sichtbaren</option>
            {meta.teams.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
      )}
      {showOwner && multiUser && (
        <div className="field">
          <label htmlFor="pf-owner">Zuständige Person</label>
          <select id="pf-owner" className="select" value={value.owner_id} onChange={(e) => onChange({ owner_id: e.target.value })}>
            <option value="">Alle</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
