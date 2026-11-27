import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../api';
import { StageChangeDialog, StageSelect } from '../components/forms';
import { ErrorBox, PageHeader, Spinner, useLoad } from '../components/ui';
import { fmtDate, fmtEur, todayYmd } from '../format';
import { useMeta, type Stage } from '../state';

export function PipelinePage() {
  const meta = useMeta();
  const [owner, setOwner] = useState('');
  const [team, setTeam] = useState('');
  const [closedDays, setClosedDays] = useState('30');
  const query = qs({ owner_id: owner, team_id: team, closed_days: closedDays });
  const { data, error, reload } = useLoad(() => api.get<{ stages: Stage[]; rows: any[] }>(`/opportunities${query}`), [query]);
  const [drag, setDrag] = useState<any>(null);
  const [over, setOver] = useState<number | null>(null);
  const [pending, setPending] = useState<{ opp: any; target: Stage } | null>(null);
  const today = todayYmd();

  const onDrop = (stage: Stage) => {
    setOver(null);
    if (drag && drag.stage_id !== stage.id) setPending({ opp: drag, target: stage });
    setDrag(null);
  };

  return (
    <>
      <PageHeader
        title="Pipeline"
        subtitle="Phase per Auswahlfeld oder per Drag-and-drop wechseln. Jeder Wechsel wird mit Zeitpunkt und Person protokolliert."
      />
      <div className="filterbar">
        {meta.users.length > 1 && (
          <div className="field">
            <label htmlFor="p-owner">Verantwortlich</label>
            <select id="p-owner" className="select" value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Alle</option>
              {meta.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
        )}
        {meta.teams.length > 1 && (
          <div className="field">
            <label htmlFor="p-team">Team</label>
            <select id="p-team" className="select" value={team} onChange={(e) => setTeam(e.target.value)}>
              <option value="">Alle</option>
              {meta.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="p-closed">Abgeschlossene / verlorene anzeigen</label>
          <select id="p-closed" className="select" value={closedDays} onChange={(e) => setClosedDays(e.target.value)}>
            <option value="7">der letzten 7 Tage</option>
            <option value="30">der letzten 30 Tage</option>
            <option value="90">der letzten 90 Tage</option>
            <option value="3650">alle</option>
          </select>
        </div>
        <div className="spacer" />
        <span className="small muted" style={{ alignSelf: 'center' }}>Neue Verkaufschancen legen Sie am Kontakt an.</span>
      </div>
      <ErrorBox error={error} />
      {!data ? <Spinner /> : (
        <div className="board">
          {data.stages.map((s) => {
            const items = data.rows.filter((o) => o.stage_id === s.id);
            return (
              <section
                key={s.id}
                className={`col ${s.kind} ${over === s.id ? 'drop' : ''}`}
                aria-label={`Phase ${s.name}, ${items.length} Einträge`}
                onDragOver={(e) => (e.preventDefault(), setOver(s.id))}
                onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
                onDrop={() => onDrop(s)}
              >
                <div className="col-head">
                  <span>{s.name}</span>
                  <span className="count">{items.length}</span>
                </div>
                <div className="col-body">
                  {items.map((o) => {
                    const overdue = o.stage_kind === 'open' && o.next_step_due && o.next_step_due < today;
                    return (
                      <article key={o.id} className="opp" draggable onDragStart={() => setDrag(o)} onDragEnd={() => setDrag(null)}>
                        <div className="t"><Link to={`/kontakte/${o.contact_id}`}>{o.contact_name}</Link></div>
                        <div className="c">{o.title}{o.product ? ` · ${o.product}` : ''}</div>
                        {o.next_step && o.stage_kind === 'open' && (
                          <div className={'next' + (overdue ? ' overdue' : '')}>
                            {o.next_step}{o.next_step_due && ` · bis ${fmtDate(o.next_step_due)}`}
                          </div>
                        )}
                        {o.lost_reason && <div className="next">Grund: {o.lost_reason}</div>}
                        <div className="meta">
                          <span>{o.owner_name}</span>
                          <span>{o.monthly_rate_cents != null ? `${fmtEur(o.monthly_rate_cents)}/M.` : `seit ${fmtDate(o.stage_changed_at)}`}</span>
                        </div>
                        <StageSelect opp={o} onChanged={reload} compact />
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {pending && <StageChangeDialog opp={pending.opp} target={pending.target} onClose={() => setPending(null)} onDone={() => (setPending(null), reload())} />}
    </>
  );
}
