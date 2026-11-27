import { ArrowLeft, BookOpen, CalendarPlus, Check, MessageSquare, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ONBOARDING_AREAS, ONBOARDING_KINDS, REVIEW_KINDS } from '../../../shared/enums';
import { api } from '../api';
import { Alert, Badge, Card, Empty, ErrorBox, Modal, PageHeader, SelectField, Spinner, TextArea, TextField, optionsFrom, useForm, useLoad, useToast } from '../components/ui';
import { addDaysYmd, fmtDate, fmtDateTime, todayYmd, toLocalInput } from '../format';
import { isLeader, useMeta } from '../state';

type Area = keyof typeof ONBOARDING_AREAS;

/** /onboarding – eigener Lernplan und/oder Betreuerseite */
export function OnboardingPage() {
  const meta = useMeta();
  const leader = isLeader(meta);
  const mine = useLoad(() => api.get('/onboarding/me'), []);
  const plans = useLoad(() => (leader ? api.get('/onboarding/plans') : Promise.resolve({ rows: [] })), [leader]);
  if (!leader) {
    if (!mine.data) return <Spinner />;
    if (!mine.data.detail) return <><PageHeader title="Mein Onboarding" /><Card><Empty title="Kein Onboarding-Plan">Ihre Führungskraft kann Ihnen einen Lernplan zuordnen.</Empty></Card></>;
    return <PlanView detail={mine.data.detail} access="self" reload={mine.reload} />;
  }
  return (
    <>
      <PageHeader title="Onboarding begleiten" subtitle="Neue Partner, die Sie als Mentor oder Führungskraft begleiten – mit offenen Rückmeldungen und anstehenden Reviews." />
      <ErrorBox error={plans.error} />
      <Card flush>
        {!plans.data ? <Spinner /> : plans.data.rows.length === 0 ? <Empty title="Aktuell begleiten Sie keine Einarbeitung" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Neue Person</th><th>Ihre Rolle</th><th>Fortschritt</th><th>Offen für Sie</th><th>Nächster Review</th></tr></thead>
              <tbody>
                {plans.data.rows.map((r: any) => (
                  <tr key={r.plan.id}>
                    <td>
                      <Link to={`/onboarding/${r.plan.user_id}`} className="cell-title">{r.plan.user_name}</Link>
                      <div className="cell-sub">Start {fmtDate(r.plan.start_date)} · Mentor {r.plan.mentor_name ?? '–'} · Buddy {r.plan.buddy_name ?? '–'}</div>
                    </td>
                    <td>{r.role === 'mentor' ? <Badge tone="gold">Mentor</Badge> : r.role === 'buddy' ? <Badge>Buddy</Badge> : <Badge tone="info">Führungskraft</Badge>}</td>
                    <td className="small">
                      Lerninhalte {r.progress.lessons_done}/{r.progress.lessons}<br />
                      Praxis durchgeführt {r.progress.practice_done}/{r.progress.practice}<br />
                      Überprüft {r.progress.verified}/{r.progress.practice}
                    </td>
                    <td>
                      <div className="chips">
                        {r.waiting.length > 0 ? <Badge tone="info">{r.waiting.length} Rückmeldung{r.waiting.length > 1 ? 'en' : ''} offen</Badge> : <span className="small muted">–</span>}
                        {r.progress.overdue > 0 && <Badge tone="warn">{r.progress.overdue} überfällig</Badge>}
                      </div>
                    </td>
                    <td>{r.nextReview ? fmtDateTime(r.nextReview.scheduled_at) : <Badge tone="warn">Noch nicht vereinbart</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {mine.data?.detail && (
        <div style={{ marginTop: 16 }}>
          <Alert tone="info">Sie haben auch einen eigenen Lernplan: <Link to={`/onboarding/${meta.user.id}`}>Mein Onboarding öffnen</Link></Alert>
        </div>
      )}
    </>
  );
}

/** /onboarding/:userId */
export function OnboardingPlanPage() {
  const { userId } = useParams();
  const { data, error, reload } = useLoad(() => api.get(`/onboarding/plans/${userId}`), [userId]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  return <PlanView detail={data.detail} access={data.access} reload={reload} />;
}

function PlanView({ detail, access, reload }: { detail: any; access: string; reload: () => void }) {
  const nav = useNavigate();
  const toast = useToast();
  const { plan, items, progress, nextReview, lastReview } = detail;
  const today = todayYmd();
  const self = access === 'self';
  const canCoach = access === 'mentor' || access === 'leader';
  const [dlg, setDlg] = useState<null | { complete: any } | { feedback: any } | 'add' | 'review'>(null);
  const close = () => setDlg(null);
  const done = () => (close(), reload());

  const completeContact = async (it: any) => {
    await api.post(`/onboarding/items/${it.id}/complete`, {});
    toast('Als erledigt markiert');
    reload();
  };
  const status = (it: any) => {
    if (it.kind === 'praxis') {
      if (it.verified_at) return <Badge tone="ok">Fähigkeit überprüft</Badge>;
      if (it.completed_at && it.feedback_at && it.feedback_at >= it.completed_at) return <Badge tone="warn">Rückmeldung erhalten – Nacharbeit</Badge>;
      if (it.completed_at) return <Badge tone="info">Durchgeführt – wartet auf Mentorfeedback</Badge>;
    } else if (it.completed_at) return <Badge tone="ok">{it.kind === 'lektion' ? 'Lerninhalt bearbeitet' : 'Erledigt'}</Badge>;
    if (it.due_date && it.due_date < today) return <Badge tone="danger">Überfällig</Badge>;
    return <Badge>Offen</Badge>;
  };

  return (
    <>
      <div style={{ marginBottom: 10 }}>
        <button className="btn ghost sm" onClick={() => nav(-1)}><ArrowLeft size={14} /> Zurück</button>
      </div>
      <PageHeader
        title={self ? 'Mein Onboarding' : `Onboarding: ${plan.user_name}`}
        subtitle={plan.goal ? `Vereinbartes Ziel: ${plan.goal}` : undefined}
        actions={canCoach && (
          <>
            <button className="btn" onClick={() => setDlg('add')}><Plus size={16} /> Schritt vereinbaren</button>
            <button className="btn primary" onClick={() => setDlg('review')}><CalendarPlus size={16} /> Review vereinbaren</button>
          </>
        )}
      />
      <div className="stack">
        <div className="grid grid-main-side">
          <div className="stack">
            <div className="progress-triple">
              <div className="pbox"><div className="label">Lerninhalte bearbeitet</div><div className="value">{progress.lessons_done}/{progress.lessons}</div><div className="hint">Video oder Lektion angesehen – kein Kompetenznachweis</div></div>
              <div className="pbox"><div className="label">Praxisaufgaben durchgeführt</div><div className="value">{progress.practice_done}/{progress.practice}</div><div className="hint">Von der neuen Person gemeldet</div></div>
              <div className="pbox"><div className="label">Fähigkeiten überprüft</div><div className="value">{progress.verified}/{progress.practice}</div><div className="hint">Vom Mentor bestätigt</div></div>
            </div>
          </div>
          <Card title="Begleitung">
            <dl className="dl">
              <dt>Start</dt><dd>{fmtDate(plan.start_date)}</dd>
              <dt>Mentor</dt><dd>{plan.mentor_name ?? '–'}</dd>
              <dt>Buddy</dt><dd>{plan.buddy_name ?? '–'}</dd>
              <dt>Nächster Review</dt><dd>{nextReview ? `${fmtDateTime(nextReview.scheduled_at)} mit ${nextReview.leader_name}` : <Badge tone="warn">Noch nicht vereinbart</Badge>}</dd>
              {lastReview?.next_steps && <><dt>Aus letztem Review</dt><dd className="small">{lastReview.next_steps}</dd></>}
            </dl>
          </Card>
        </div>

        {(Object.keys(ONBOARDING_AREAS) as Area[]).map((area) => {
          const list = items.filter((i: any) => i.area === area);
          if (!list.length) return null;
          const doneCount = list.filter((i: any) => (i.kind === 'praxis' ? i.verified_at : i.completed_at)).length;
          return (
            <section className="card" key={area}>
              <div className="area-head">
                <h3>{ONBOARDING_AREAS[area].label}</h3>
                <span className="hint">{ONBOARDING_AREAS[area].hint}</span>
                <span className="count">{doneCount}/{list.length} abgeschlossen</span>
              </div>
              {list.map((it: any) => (
                <div className="step" key={it.id}>
                  <div>
                    <div className="kind-tag">{ONBOARDING_KINDS[it.kind as keyof typeof ONBOARDING_KINDS]}</div>
                    <div className="title">{it.title}</div>
                    <div className="meta">
                      {status(it)}
                      {it.due_date && <span>fällig {fmtDate(it.due_date)}</span>}
                      {it.completed_at && <span>· erledigt {fmtDate(it.completed_at)}</span>}
                    </div>
                    {it.completion_note && <div className="small" style={{ marginTop: 4 }}>Notiz: {it.completion_note}</div>}
                    {it.feedback && <div className="fb"><strong>{it.verified_at ? 'Überprüft' : 'Rückmeldung'} von {it.verified_by_name ?? it.feedback_by_name}:</strong> {it.feedback}</div>}
                  </div>
                  <div className="actions">
                    {it.lesson_id && it.course_id && (
                      <Link className="btn sm" to={`/kurse/${it.course_id}?lektion=${it.lesson_id}`}><BookOpen size={14} /> Lektion öffnen</Link>
                    )}
                    {self && it.kind === 'praxis' && !it.verified_at && (
                      <button className="btn sm primary" onClick={() => setDlg({ complete: it })}>{it.completed_at ? 'Erneut melden' : 'Als durchgeführt melden'}</button>
                    )}
                    {self && it.kind === 'lektion' && !it.completed_at && !it.lesson_id && (
                      <button className="btn sm primary" onClick={() => setDlg({ complete: it })}>Als bearbeitet markieren</button>
                    )}
                    {(self || canCoach) && it.kind === 'kontakt' && !it.completed_at && (
                      <button className="btn sm" onClick={() => completeContact(it)}><Check size={14} /> Hat stattgefunden</button>
                    )}
                    {canCoach && it.kind === 'praxis' && it.completed_at && !it.verified_at && (
                      <button className="btn sm gold" onClick={() => setDlg({ feedback: it })}><MessageSquare size={14} /> Feedback geben</button>
                    )}
                  </div>
                </div>
              ))}
            </section>
          );
        })}
      </div>

      <Modal title="Praxisaufgabe melden" open={!!dlg && typeof dlg === 'object' && 'complete' in dlg} onClose={close}>
        {dlg && typeof dlg === 'object' && 'complete' in dlg && <CompleteForm item={dlg.complete} onDone={done} onCancel={close} />}
      </Modal>
      <Modal title="Mentorfeedback" open={!!dlg && typeof dlg === 'object' && 'feedback' in dlg} onClose={close}>
        {dlg && typeof dlg === 'object' && 'feedback' in dlg && <FeedbackForm item={dlg.feedback} onDone={done} onCancel={close} />}
      </Modal>
      <Modal title="Schritt vereinbaren" open={dlg === 'add'} onClose={close}>
        {dlg === 'add' && <AddItemForm userId={plan.user_id} onDone={done} onCancel={close} />}
      </Modal>
      <Modal title={`Review vereinbaren: ${plan.user_name}`} open={dlg === 'review'} onClose={close}>
        {dlg === 'review' && <PlanReviewForm userId={plan.user_id} onDone={done} onCancel={close} />}
      </Modal>
    </>
  );
}

function CompleteForm({ item, onDone, onCancel }: { item: any; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const f = useForm({ note: item.completion_note ?? '' });
  const submit = () =>
    f.run(async () => {
      await api.post(`/onboarding/items/${item.id}/complete`, { note: f.values.note });
      toast('Gemeldet – Ihr Mentor gibt Rückmeldung');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <p style={{ margin: 0 }}><strong>{item.title}</strong></p>
      <TextArea label="Kurze Reflexion (optional)" value={f.values.note} onChange={f.set('note')} rows={3} help="Was lief gut? Wo bist du unsicher? Das hilft deinem Mentor beim Feedback." />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy}>Als durchgeführt melden</button>
      </div>
    </form>
  );
}

function FeedbackForm({ item, onDone, onCancel }: { item: any; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const f = useForm({ feedback: '', verified: true });
  const submit = () =>
    f.run(async () => {
      await api.post(`/onboarding/items/${item.id}/feedback`, f.values);
      toast(f.values.verified ? 'Fähigkeit als überprüft bestätigt' : 'Rückmeldung gespeichert');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <p style={{ margin: 0 }}><strong>{item.title}</strong></p>
      {item.completion_note && <div className="result-box small">Reflexion: {item.completion_note}</div>}
      <TextArea label="Rückmeldung" required value={f.values.feedback} onChange={f.set('feedback')} error={f.errors.feedback} rows={3} />
      <label className="row" style={{ gap: 8 }}>
        <input type="checkbox" checked={f.values.verified} onChange={(e) => f.set('verified')(e.target.checked)} />
        Fähigkeit in der Praxis überprüft und sicher umgesetzt
      </label>
      <p className="small muted" style={{ margin: 0 }}>Ohne Haken bleibt die Aufgabe offen und gilt als „Nacharbeit“.</p>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy || !f.values.feedback.trim()}>Feedback speichern</button>
      </div>
    </form>
  );
}

function AddItemForm({ userId, onDone, onCancel }: { userId: number; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const f = useForm({ area: 'culture', kind: 'praxis', title: '', description: '', due_date: addDaysYmd(todayYmd(), 7) });
  const submit = () =>
    f.run(async () => {
      await api.post(`/onboarding/plans/${userId}/items`, f.values);
      toast('Schritt vereinbart');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <div className="form-grid">
        <SelectField label="Bereich" value={f.values.area} onChange={f.set('area')} options={Object.entries(ONBOARDING_AREAS).map(([value, a]) => ({ value, label: a.label }))} />
        <SelectField label="Art" value={f.values.kind} onChange={f.set('kind')} options={optionsFrom(ONBOARDING_KINDS)} />
      </div>
      <TextField label="Titel" required value={f.values.title} onChange={f.set('title')} error={f.errors.title} />
      <TextField label="Fällig am" type="date" value={f.values.due_date} onChange={f.set('due_date')} />
      <TextArea label="Beschreibung" value={f.values.description} onChange={f.set('description')} rows={2} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy || !f.values.title.trim()}>Vereinbaren</button>
      </div>
    </form>
  );
}

function PlanReviewForm({ userId, onDone, onCancel }: { userId: number; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const d = new Date(Date.now() + 5 * 86400000);
  d.setHours(18, 0, 0, 0);
  const f = useForm({ scheduled_at: toLocalInput(d.toISOString()), agenda: '' });
  const submit = () =>
    f.run(async () => {
      await api.post('/reviews', { partner_id: userId, kind: 'onboarding', scheduled_at: new Date(f.values.scheduled_at).toISOString(), agenda: f.values.agenda });
      toast('Review vereinbart');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <TextField label="Datum und Uhrzeit" type="datetime-local" required value={f.values.scheduled_at} onChange={f.set('scheduled_at')} />
      <TextArea label="Agenda" value={f.values.agenda} onChange={f.set('agenda')} rows={2} />
      <p className="small muted" style={{ margin: 0 }}>{REVIEW_KINDS.onboarding} – es wird keine Einladung versendet.</p>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy}>Review vereinbaren</button>
      </div>
    </form>
  );
}
