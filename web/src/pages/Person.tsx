import { ArrowLeft, CalendarPlus, GraduationCap, ListPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { REVIEW_KINDS, REVIEW_STATUS, ROLES } from '../../../shared/enums';
import { api } from '../api';
import { HintBadges, PerfTable } from '../components/metrics';
import { PeriodFilter, periodQs, usePeriod } from '../components/PeriodFilter';
import { Badge, Card, Empty, ErrorBox, Modal, SelectField, Spinner, TextArea, TextField, useForm, useLoad, useToast } from '../components/ui';
import { addDaysYmd, fmtDate, fmtDateTime, relativeDays, toLocalInput, todayYmd } from '../format';
import { useMeta } from '../state';

export function PersonPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [p, setP] = usePeriod();
  const q = periodQs({ from: p.from, to: p.to });
  const { data, error, reload } = useLoad(() => api.get(`/structure/people/${id}?${q}`), [id, q]);
  const [dlg, setDlg] = useState<null | 'task' | 'review' | 'onboarding' | { review: any }>(null);
  const today = todayYmd();

  if (error) return <><Link to="/struktur" className="small"><ArrowLeft size={13} /> Struktur</Link><ErrorBox error={error} /></>;
  if (!data) return <Spinner />;
  const u = data.person;
  const close = () => setDlg(null);
  const done = () => (close(), reload());

  return (
    <>
      <div style={{ marginBottom: 10 }}>
        <button className="btn ghost sm" onClick={() => nav(-1)}><ArrowLeft size={14} /> Zurück</button>
      </div>
      <div className="person-head">
        <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
          <div className="avatar" aria-hidden>{u.name.split(' ').map((s: string) => s[0]).join('').slice(0, 2)}</div>
          <div>
            <h1>{u.name}</h1>
            <div className="chips" style={{ marginTop: 6 }}>
              <Badge>{ROLES[u.role as keyof typeof ROLES]}</Badge>
              <Badge tone="gold">Karrierestufe: {u.career_label ?? 'offen'}</Badge>
              {data.direct.length > 0 && <Badge tone="info">Führungsverantwortung: {data.direct.length} direkt, {data.structure_count} gesamt</Badge>}
              {u.team_name && <Badge>{u.team_name}</Badge>}
            </div>
            <div className="small muted" style={{ marginTop: 6 }}>
              Zuständige Führungsperson: {u.manager_id ? <Link to={`/struktur/${u.manager_id}`}>{u.manager_name}</Link> : '–'}
            </div>
          </div>
        </div>
        {data.can_manage && (
          <div className="page-actions">
            <button className="btn" onClick={() => setDlg('task')}><ListPlus size={16} /> Aufgabe vereinbaren</button>
            <button className="btn primary" onClick={() => setDlg('review')}><CalendarPlus size={16} /> Review vereinbaren</button>
          </div>
        )}
      </div>

      {data.hints.length > 0 && (
        <div className="card" style={{ padding: '12px 16px', marginBottom: 16 }}>
          <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Beobachtbare Sachverhalte (Stand heute)</div>
          <HintBadges hints={data.hints} />
        </div>
      )}

      <PeriodFilter value={p} onChange={setP} showScope={false} />

      <div className="stack">
        {data.performance && (
          <Card title="Leistung im Zeitraum" hint={data.direct.length ? 'Eigene Leistung, direktes Team und gesamte Unterstruktur – Zahlen anklicken für die Datensätze' : 'Eigene Leistung – Zahlen anklicken für die Datensätze'} flush>
            <PerfTable perf={data.performance} personId={u.id} period={p} ownOnly={data.direct.length === 0} />
          </Card>
        )}

        <div className="grid grid-2">
          <Card title="Offene Aufgaben & vereinbarte Schritte" flush>
            {data.tasks.length === 0 ? <Empty title="Keine offenen Aufgaben" /> : data.tasks.slice(0, 12).map((t: any) => (
              <div className="list-item" key={t.id}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="cell-title">{t.title}</div>
                  <div className="cell-sub">
                    {t.related_user_id === u.id && t.assignee_id !== u.id ? `Führungsaufgabe von ${t.assignee_name}` : t.contact_id ? <Link to={`/kontakte/${t.contact_id}`}>{t.contact_name}</Link> : t.related_user_id ? 'Vereinbarter Entwicklungsschritt' : 'Ohne Kontakt'}
                  </div>
                </div>
                <Badge tone={t.due_date < today ? 'danger' : t.due_date === today ? 'warn' : undefined}>{relativeDays(t.due_date, today)}</Badge>
              </div>
            ))}
          </Card>
          <Card title="Reviews & Entwicklungsgespräche" flush>
            {data.reviews.length === 0 ? <Empty title="Noch keine Reviews" /> : data.reviews.map((r: any) => (
              <div className="list-item" key={r.id}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="cell-title">{REVIEW_KINDS[r.kind as keyof typeof REVIEW_KINDS]} · {fmtDateTime(r.scheduled_at)}</div>
                  <div className="cell-sub">mit {r.leader_name}{r.agenda && ` · ${r.agenda}`}</div>
                  {r.next_steps && <div className="small" style={{ marginTop: 3 }}>Nächste Schritte: {r.next_steps}</div>}
                </div>
                <Badge tone={r.status === 'durchgefuehrt' ? 'ok' : r.status === 'geplant' ? 'info' : undefined}>{REVIEW_STATUS[r.status as keyof typeof REVIEW_STATUS]}</Badge>
                {data.can_manage && r.status === 'geplant' && <button className="btn sm" onClick={() => setDlg({ review: r })}>Dokumentieren</button>}
              </div>
            ))}
          </Card>
        </div>

        <div className="grid grid-2">
          <Card title="Direkt zugeordnete Partner" hint={`Gesamte Unterstruktur: ${data.structure_count} Personen`} flush>
            {data.direct.length === 0 ? <Empty title="Keine direkt zugeordneten Personen" /> : data.direct.map((d: any) => (
              <div className="list-item" key={d.id}>
                <div style={{ flex: 1 }}>
                  <Link to={`/struktur/${d.id}`} className="person-name">{d.name}</Link>
                  <div className="person-meta">{ROLES[d.role as keyof typeof ROLES]} · {d.career_label ?? 'Stufe offen'}</div>
                </div>
              </div>
            ))}
          </Card>
          <Card title="Onboarding" actions={data.onboarding && <Link to={`/onboarding/${u.id}`} className="btn sm"><GraduationCap size={14} /> Lernplan</Link>}>
            {!data.onboarding ? (
              <Empty title="Kein aktiver Onboarding-Plan">
                {data.can_manage && <div style={{ marginTop: 10 }}><button className="btn primary sm" onClick={() => setDlg('onboarding')}><GraduationCap size={14} /> Onboarding starten</button></div>}
              </Empty>
            ) : (
              <>
                <dl className="dl">
                  <dt>Start</dt><dd>{fmtDate(data.onboarding.start_date)}</dd>
                  <dt>Mentor</dt><dd>{data.onboarding.mentor_name ?? '–'}</dd>
                  <dt>Buddy</dt><dd>{data.onboarding.buddy_name ?? '–'}</dd>
                  <dt>Lerninhalte</dt><dd>{data.onboarding.lessons_done}/{data.onboarding.lessons} bearbeitet</dd>
                  <dt>Praxisaufgaben</dt><dd>{data.onboarding.practice_done}/{data.onboarding.practice} durchgeführt, {data.onboarding.verified} überprüft</dd>
                </dl>
              </>
            )}
          </Card>
        </div>
      </div>

      <Modal title={`Aufgabe vereinbaren: ${u.name}`} open={dlg === 'task'} onClose={close}>
        {dlg === 'task' && <LeadTaskForm person={u} onDone={done} onCancel={close} />}
      </Modal>
      <Modal title={`Review vereinbaren: ${u.name}`} open={dlg === 'review'} onClose={close}>
        {dlg === 'review' && <ReviewForm person={u} hasPlan={!!data.onboarding} onDone={done} onCancel={close} />}
      </Modal>
      <Modal title={`Onboarding starten: ${u.name}`} open={dlg === 'onboarding'} onClose={close}>
        {dlg === 'onboarding' && <StartOnboardingForm person={u} onDone={done} onCancel={close} />}
      </Modal>
      <Modal title="Review dokumentieren" open={!!dlg && typeof dlg === 'object'} onClose={close}>
        {dlg && typeof dlg === 'object' && <ReviewDocForm review={dlg.review} onDone={done} onCancel={close} />}
      </Modal>
    </>
  );
}

function LeadTaskForm({ person, onDone, onCancel }: { person: any; onDone: () => void; onCancel: () => void }) {
  const meta = useMeta();
  const toast = useToast();
  const f = useForm({ title: '', due_date: addDaysYmd(todayYmd(), 3), who: 'person', details: '' });
  const v = f.values;
  const submit = () =>
    f.run(async () => {
      await api.post('/tasks', { title: v.title, due_date: v.due_date, details: v.details, assignee_id: v.who === 'person' ? person.id : meta.user.id, related_user_id: person.id });
      toast('Aufgabe vereinbart');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <TextField label="Aufgabe" required value={v.title} onChange={f.set('title')} error={f.errors.title} autoFocus placeholder="z. B. Überfällige Follow-ups gemeinsam durchgehen" />
      <div className="form-grid">
        <SelectField label="Zuständig" value={v.who} onChange={f.set('who')} options={[{ value: 'person', label: `${person.name} (vereinbarter Schritt)` }, { value: 'me', label: 'Ich (Erinnerung als Führungsaufgabe)' }]} />
        <TextField label="Fällig am" type="date" required value={v.due_date} onChange={f.set('due_date')} error={f.errors.due_date} />
      </div>
      <TextArea label="Details" value={v.details} onChange={f.set('details')} rows={2} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy || !v.title.trim()}>Aufgabe vereinbaren</button>
      </div>
    </form>
  );
}

function ReviewForm({ person, hasPlan, onDone, onCancel }: { person: any; hasPlan: boolean; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const d = new Date(Date.now() + 3 * 86400000);
  d.setHours(18, 0, 0, 0);
  const f = useForm({ scheduled_at: toLocalInput(d.toISOString()), kind: hasPlan ? 'onboarding' : 'entwicklung', agenda: '' });
  const v = f.values;
  const submit = () =>
    f.run(async () => {
      await api.post('/reviews', { partner_id: person.id, kind: v.kind, scheduled_at: new Date(v.scheduled_at).toISOString(), agenda: v.agenda });
      toast('Review vereinbart');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <div className="form-grid">
        <TextField label="Datum und Uhrzeit" type="datetime-local" required value={v.scheduled_at} onChange={f.set('scheduled_at')} error={f.errors.scheduled_at} />
        <SelectField label="Art" value={v.kind} onChange={f.set('kind')} options={Object.entries(REVIEW_KINDS).map(([value, label]) => ({ value, label }))} />
      </div>
      <TextArea label="Agenda" value={v.agenda} onChange={f.set('agenda')} rows={2} help="Beobachtbare Punkte, z. B. „Follow-ups der letzten Woche gemeinsam ansehen“." />
      <p className="small muted" style={{ margin: 0 }}>Es wird keine Einladung versendet. Der Termin wird intern erfasst.</p>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy}>Review vereinbaren</button>
      </div>
    </form>
  );
}

function ReviewDocForm({ review, onDone, onCancel }: { review: any; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const f = useForm({ notes: review.notes ?? '', next_steps: review.next_steps ?? '', status: 'durchgefuehrt' });
  const v = f.values;
  const submit = () =>
    f.run(async () => {
      await api.patch(`/reviews/${review.id}`, v);
      toast('Review gespeichert');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <SelectField label="Status" value={v.status} onChange={f.set('status')} options={Object.entries(REVIEW_STATUS).map(([value, label]) => ({ value, label }))} />
      <TextArea label="Notizen" value={v.notes} onChange={f.set('notes')} rows={3} />
      <TextArea label="Vereinbarte nächste Schritte" value={v.next_steps} onChange={f.set('next_steps')} rows={2} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy}>Speichern</button>
      </div>
    </form>
  );
}

function StartOnboardingForm({ person, onDone, onCancel }: { person: any; onDone: () => void; onCancel: () => void }) {
  const meta = useMeta();
  const toast = useToast();
  const f = useForm({ mentor_id: String(meta.user.id), buddy_id: '', start_date: todayYmd(), goal: '' });
  const people = meta.users.filter((x) => x.active && x.id !== person.id);
  const submit = () =>
    f.run(async () => {
      await api.post('/onboarding/plans', { user_id: person.id, ...f.values });
      toast('Onboarding-Plan angelegt');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <p className="small muted" style={{ margin: 0 }}>Legt den Standardplan nach den fünf Cs an (17 Schritte mit Fälligkeiten ab Startdatum, verknüpft mit dem Grundkurs). Schritte lassen sich danach ergänzen.</p>
      <div className="form-grid">
        <SelectField label="Mentor" value={f.values.mentor_id} onChange={f.set('mentor_id')} options={people.map((x) => ({ value: x.id, label: x.name }))} />
        <SelectField label="Buddy" value={f.values.buddy_id} onChange={f.set('buddy_id')} placeholder="– noch offen –" options={people.map((x) => ({ value: x.id, label: x.name }))} />
        <TextField label="Startdatum" type="date" required value={f.values.start_date} onChange={f.set('start_date')} error={f.errors.start_date} />
      </div>
      <TextArea label="Vereinbartes Ziel (optional)" value={f.values.goal} onChange={f.set('goal')} rows={2} help="z. B. „In den ersten 90 Tagen sicher Erstgespräche führen“ – ohne Umsatzversprechen." />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy}>Onboarding starten</button>
      </div>
    </form>
  );
}
