import { CalendarClock, Info } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { APPOINTMENT_STATUS } from '../../../shared/enums';
import { api, qs } from '../api';
import { PeriodFilter, periodQs, usePeriod, type PeriodState } from '../components/PeriodFilter';
import { Badge, Card, Empty, ErrorBox, PageHeader, Spinner, useLoad, useToast } from '../components/ui';
import { fmtDate, fmtNum, fmtPct, fmtWeekday, fmtTime, relativeDays } from '../format';
import { useMeta } from '../state';

export interface MetricView { key: string; label: string; kind: 'period' | 'snapshot'; basis: string; definition: string; value: number; previous: number | null }
export interface RateView { key: string; label: string; numerator: number; denominator: number; value: number | null; definition: string; previous: { value: number | null; numerator: number; denominator: number } }
interface DashData { period: { from: string; to: string }; previous: { from: string; to: string }; metrics: MetricView[]; rates: RateView[] }

const SNAPSHOT_KEYS = ['tasks_overdue', 'tasks_upcoming', 'opps_no_followup', 'appts_open_result'];
const PERIOD_KEYS = ['contacts_new', 'appts_booked', 'appts_due', 'appts_attended', 'opps_application', 'opps_won'];

export function KpiTile({ m, onOpen, tone }: { m: MetricView; onOpen: () => void; tone?: 'attention' | 'attention-warn' }) {
  return (
    <button className={'kpi ' + (m.value > 0 && tone ? tone : '')} onClick={onOpen} title={`${m.definition}\nGefiltert nach: ${m.basis}`} aria-label={`${m.label}: ${m.value}. Datensätze anzeigen`}>
      <span className="label">{m.label}</span>
      <span className="value">{fmtNum(m.value)}</span>
      <span className="sub">{m.kind === 'period' ? `Vorperiode: ${m.previous === null ? '–' : fmtNum(m.previous)}` : 'Stand heute'}</span>
    </button>
  );
}

export function RateTile({ r, onOpen }: { r: RateView; onOpen: (key: string) => void }) {
  const keys: Record<string, [string, string]> = {
    rate_confirmation: ['appts_booked_confirmed', 'appts_booked'],
    rate_attendance: ['appts_attended', 'appts_due'],
    rate_win: ['opps_won', 'opps_closed'],
  };
  const [num, den] = keys[r.key] ?? ['', ''];
  return (
    <div className="rate">
      <div className="top">
        <h3>{r.label}</h3>
        <span className={'value' + (r.value === null ? ' nodata' : '')}>{fmtPct(r.value)}</span>
      </div>
      <div className="bar" aria-hidden><i style={{ width: `${Math.round((r.value ?? 0) * 100)}%` }} /></div>
      <div className="frac">
        <button onClick={() => onOpen(num)}>{fmtNum(r.numerator)}</button> von <button onClick={() => onOpen(den)}>{fmtNum(r.denominator)}</button>
        <span className="muted"> · Vorperiode: {fmtPct(r.previous.value)}</span>
      </div>
      <div className="def">{r.definition}</div>
    </div>
  );
}

export function openMetric(nav: ReturnType<typeof useNavigate>, key: string, p: PeriodState) {
  nav(`/kennzahl/${key}?${periodQs(p)}`);
}

export function DashboardPage() {
  const meta = useMeta();
  const nav = useNavigate();
  const toast = useToast();
  const [p, setP] = usePeriod();
  const q = periodQs(p);
  const dash = useLoad(() => api.get<DashData>(`/metrics/dashboard?${q}`), [q]);
  const filterQs = qs({ owner_id: p.owner_id, team_id: p.team_id });
  const appts = useLoad(() => api.get<{ rows: any[] }>(`/appointments${qs({ view: 'upcoming', owner_id: p.owner_id, team_id: p.team_id })}`), [filterQs]);
  const tasks = useLoad(() => api.get<{ rows: any[]; today: string }>(`/tasks${qs({ view: 'open', assignee_id: p.owner_id, team_id: p.team_id })}`), [filterQs]);

  const byKey = Object.fromEntries((dash.data?.metrics ?? []).map((m) => [m.key, m]));
  const open = (key: string) => openMetric(nav, key, p);
  const today = tasks.data?.today;
  const dueTasks = (tasks.data?.rows ?? []).filter((t) => today && t.due_date <= today).slice(0, 8);
  const nextAppts = (appts.data?.rows ?? []).slice(0, 7);

  const complete = async (id: number) => {
    await api.post(`/tasks/${id}/complete`);
    toast('Aufgabe erledigt');
    tasks.reload();
    dash.reload();
  };

  return (
    <>
      <PageHeader title="Übersicht" subtitle={`Guten Tag, ${meta.user.name.split(' ')[0]}. Hier sehen Sie, was heute ansteht und wie sich der Zeitraum entwickelt.`} />
      <PeriodFilter value={p} onChange={setP} />
      <ErrorBox error={dash.error} />
      {!dash.data ? (
        <Spinner />
      ) : (
        <div className="stack">
          <div>
            <div className="kpi-group-title">Handlungsbedarf <span>Stand heute, unabhängig vom Zeitraum</span></div>
            <div className="kpis">
              {SNAPSHOT_KEYS.map((k) => byKey[k] && (
                <KpiTile key={k} m={byKey[k]} onOpen={() => open(k)} tone={k === 'tasks_overdue' ? 'attention' : k === 'tasks_upcoming' ? undefined : 'attention-warn'} />
              ))}
            </div>
          </div>
          <div>
            <div className="kpi-group-title">
              Zeitraum <span>{fmtDate(dash.data.period.from)} – {fmtDate(dash.data.period.to)} · Vergleich mit {fmtDate(dash.data.previous.from)} – {fmtDate(dash.data.previous.to)}</span>
            </div>
            <div className="kpis">{PERIOD_KEYS.map((k) => byKey[k] && <KpiTile key={k} m={byKey[k]} onOpen={() => open(k)} />)}</div>
          </div>
          <div>
            <div className="kpi-group-title">
              Quoten <span>Zähler und Nenner anklicken, um die Datensätze zu sehen · <Link to="/auswertung#definitionen"><Info size={12} /> Definitionen</Link></span>
            </div>
            <div className="rates">{dash.data.rates.map((r) => <RateTile key={r.key} r={r} onOpen={open} />)}</div>
          </div>

          <div className="grid grid-2">
            <Card title="Fällige Aufgaben" hint="Überfällig und heute" actions={<Link to="/aufgaben" className="btn sm">Alle Aufgaben</Link>} flush>
              {!tasks.data ? <Spinner /> : dueTasks.length === 0 ? (
                <Empty title="Nichts Überfälliges">Alle fälligen Aufgaben sind erledigt.</Empty>
              ) : (
                dueTasks.map((t) => (
                  <div className="list-item" key={t.id}>
                    <button className="check" onClick={() => complete(t.id)} aria-label={`Aufgabe „${t.title}“ als erledigt markieren`} title="Als erledigt markieren" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="cell-title">{t.title}</div>
                      <div className="cell-sub">
                        {t.contact_id ? <Link to={`/kontakte/${t.contact_id}`}>{t.contact_name}</Link> : 'Ohne Kontakt'} · {t.assignee_name}
                      </div>
                    </div>
                    <Badge tone={t.due_date < today! ? 'danger' : 'warn'}>{relativeDays(t.due_date, today)}</Badge>
                  </div>
                ))
              )}
            </Card>
            <Card title="Nächste Termine" actions={<Link to="/termine" className="btn sm">Alle Termine</Link>} flush>
              {!appts.data ? <Spinner /> : nextAppts.length === 0 ? (
                <Empty title="Keine anstehenden Termine" />
              ) : (
                nextAppts.map((a) => (
                  <div className="list-item" key={a.id}>
                    <div className="tl-icon"><CalendarClock size={15} aria-hidden /></div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="cell-title">{a.title} · <Link to={`/kontakte/${a.contact_id}`}>{a.contact_name}</Link></div>
                      <div className="cell-sub">{fmtWeekday(a.starts_at)}, {fmtTime(a.starts_at)} Uhr · {a.owner_name}</div>
                    </div>
                    <Badge tone={a.status === 'bestaetigt' ? 'ok' : undefined}>{APPOINTMENT_STATUS[a.status as keyof typeof APPOINTMENT_STATUS]}</Badge>
                  </div>
                ))
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
