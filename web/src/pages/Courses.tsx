import { ArrowLeft, Check, CheckCircle2, ExternalLink, FileText, Pencil, PlayCircle, Plus } from 'lucide-react';
import { useState } from 'react';
import { ErrorBox as Err, Modal, TextArea, TextField, useForm } from '../components/ui';
import { useMeta } from '../state';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Alert, Badge, Card, Empty, ErrorBox, PageHeader, Spinner, useLoad, useToast } from '../components/ui';

export function CoursesPage() {
  const { data, error } = useLoad(() => api.get('/courses'), []);
  return (
    <>
      <PageHeader title="Kurse" subtitle="Lerninhalte mit Praxisaufgaben – verbunden mit dem persönlichen Lernplan." />
      <ErrorBox error={error} />
      <div className="stack">
        <Alert tone="info">
          Beispielkurse mit Platzhaltern: Videos und Unterlagen sind noch nicht hinterlegt. Später können eigene Videos oder Links zu Skool-Lektionen eingetragen werden. Eine automatische Skool-Synchronisierung gibt es nicht.
        </Alert>
        {!data ? <Spinner /> : data.rows.length === 0 ? <Card><Empty title="Noch keine Kurse" /></Card> : (
          <div className="grid grid-2">
            {data.rows.map((c: any) => (
              <Link key={c.id} to={`/kurse/${c.id}`} className="card" style={{ padding: 18, textDecoration: 'none', color: 'inherit', display: 'block' }}>
                <h2 style={{ marginBottom: 6 }}>{c.title}</h2>
                <p className="small muted" style={{ marginTop: 0 }}>{c.description}</p>
                <div className="small">{c.modules} Module · {c.lessons} Lektionen · <strong>{c.done}</strong> von Ihnen bearbeitet</div>
                <div className="bar" aria-hidden><i style={{ width: `${Math.round((c.done / Math.max(1, c.lessons)) * 100)}%` }} /></div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

export function CourseDetailPage() {
  const { id } = useParams();
  const meta = useMeta();
  const admin = meta.user.role === 'admin';
  const [edit, setEdit] = useState<null | { lesson?: any; moduleId?: number }>(null);
  const [newModule, setNewModule] = useState('');
  const [sp, setSp] = useSearchParams();
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api.get(`/courses/${id}`), [id]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const lessons = data.modules.flatMap((m: any) => m.lessons);
  const current = lessons.find((l: any) => String(l.id) === sp.get('lektion')) ?? lessons[0];
  const complete = async () => {
    await api.post(`/courses/lessons/${current.id}/complete`);
    toast(current.plan_item_id ? 'Lektion bearbeitet – im Lernplan vermerkt' : 'Lektion als bearbeitet markiert');
    reload();
  };
  return (
    <>
      <div style={{ marginBottom: 10 }}><Link to="/kurse" className="small"><ArrowLeft size={13} style={{ verticalAlign: -2 }} /> Kurse</Link></div>
      <PageHeader title={data.course.title} subtitle={data.course.description} />
      <div className="course-layout">
        <nav className="card" aria-label="Lektionen">
          <ul className="lesson-nav">
            {data.modules.map((m: any) => (
              <li key={m.id}>
                <div className="mod row" style={{ justifyContent: 'space-between' }}>
                  <span>{m.title}</span>
                  {admin && <button className="icon-btn" aria-label={`Lektion zu ${m.title} hinzufügen`} title="Lektion hinzufügen" onClick={() => setEdit({ moduleId: m.id })}><Plus size={14} /></button>}
                </div>
                <ul className="lesson-nav">
                  {m.lessons.map((l: any) => (
                    <li key={l.id}>
                      <button aria-current={current?.id === l.id} onClick={() => setSp({ lektion: String(l.id) }, { replace: true })}>
                        {l.completed_at ? <CheckCircle2 size={16} color="var(--ok)" aria-label="bearbeitet" /> : <PlayCircle size={16} color="var(--text-3)" aria-hidden />}
                        <span>{l.title}<span className="small muted"> · {l.duration_min} Min.</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          {admin && (
            <form className="row" style={{ padding: '10px 16px', borderTop: '1px solid var(--border)' }} onSubmit={async (e) => {
              e.preventDefault();
              if (!newModule.trim()) return;
              await api.post(`/courses/${id}/modules`, { title: newModule });
              setNewModule('');
              reload();
            }}>
              <input className="input" style={{ flex: 1 }} placeholder="Neues Modul" aria-label="Neues Modul" value={newModule} onChange={(e) => setNewModule(e.target.value)} />
              <button className="btn sm" disabled={!newModule.trim()}>Hinzufügen</button>
            </form>
          )}
        </nav>
        {current && (
          <div className="stack">
            <section className="card">
              <div className="card-body">
                {admin && (
                  <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 10 }}>
                    <button className="btn sm" onClick={() => setEdit({ lesson: current })}><Pencil size={14} /> Lektion bearbeiten</button>
                  </div>
                )}
                {current.video_url || current.external_url ? (
                  <div className="video-placeholder">
                    <div>
                      <PlayCircle size={40} aria-hidden />
                      <strong>{current.title}</strong>
                      <div className="row" style={{ justifyContent: 'center', marginTop: 10 }}>
                        {current.video_url && <a className="btn gold" href={current.video_url} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Video öffnen</a>}
                        {current.external_url && <a className="btn" href={current.external_url} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Lektion in Skool öffnen</a>}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="video-placeholder" role="img" aria-label="Platzhalter für das Lektionsvideo">
                    <div>
                      <PlayCircle size={40} aria-hidden />
                      <strong>Videobereich – Beispiel</strong>
                      <span className="small">Hier erscheint das Lektionsvideo{current.duration_min ? ` (${current.duration_min} Min.)` : ''} oder ein Link zur Skool-Lektion. Noch kein Medium hinterlegt.{admin && ' Über „Lektion bearbeiten“ eintragen.'}</span>
                    </div>
                  </div>
                )}
                <h2 style={{ margin: '16px 0 6px' }}>{current.title}</h2>
                <p style={{ marginTop: 0 }}>{current.summary}</p>
                <div className="row">
                  {current.completed_at ? (
                    <Badge tone="ok"><Check size={12} /> Lerninhalt bearbeitet</Badge>
                  ) : (
                    <button className="btn primary" onClick={complete}><Check size={16} /> Lektion als bearbeitet markieren</button>
                  )}
                  {current.plan_item_id && <Link to="/onboarding" className="btn ghost sm">Teil meines Lernplans</Link>}
                </div>
                <p className="small muted" style={{ marginBottom: 0 }}>„Bearbeitet“ zeigt nur, dass der Inhalt angesehen wurde. Ein Kompetenznachweis entsteht erst durch die Praxisaufgabe und die Überprüfung durch den Mentor.</p>
              </div>
            </section>
            <div className="grid grid-2">
              <Card title="Materialien">
                {current.materials.length === 0 ? <span className="small muted">Keine Materialien vorgesehen.</span> : (
                  <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
                    {current.materials.map((m: string) => (
                      <li key={m} className="row" style={{ marginBottom: 6 }}>
                        <FileText size={16} color="var(--text-3)" aria-hidden />
                        {/^https?:\/\//.test(m) ? <a href={m} target="_blank" rel="noreferrer">{m}</a> : <>{m} <Badge>Bezeichnung</Badge></>}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card title="Praxisaufgabe">
                {current.practice_task ? (
                  <>
                    <p style={{ marginTop: 0 }}>{current.practice_task}</p>
                    <p className="small muted" style={{ marginBottom: 0 }}>Die Praxisaufgabe wird im Lernplan gemeldet und vom Mentor überprüft.</p>
                    <Link to="/onboarding" className="btn sm" style={{ marginTop: 8 }}>Zum Lernplan</Link>
                  </>
                ) : <span className="small muted">Zu dieser Lektion gehört keine eigene Praxisaufgabe.</span>}
              </Card>
            </div>
          </div>
        )}
      </div>
      <Modal title={edit?.lesson ? 'Lektion bearbeiten' : 'Lektion hinzufügen'} open={!!edit} onClose={() => setEdit(null)} wide>
        {edit && <LessonForm lesson={edit.lesson} moduleId={edit.moduleId} onDone={() => (setEdit(null), reload())} onCancel={() => setEdit(null)} />}
      </Modal>
    </>
  );
}

function LessonForm({ lesson, moduleId, onDone, onCancel }: { lesson?: any; moduleId?: number; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const f = useForm({
    title: lesson?.title ?? '',
    summary: lesson?.summary ?? '',
    duration_min: String(lesson?.duration_min ?? ''),
    video_url: lesson?.video_url ?? '',
    external_url: lesson?.external_url ?? '',
    materials: (lesson?.materials ?? []).join('\n'),
    practice_task: lesson?.practice_task ?? '',
  });
  const v = f.values;
  const submit = () =>
    f.run(async () => {
      const body = { ...v, materials: v.materials.split('\n').map((x: string) => x.trim()).filter(Boolean) };
      if (lesson) await api.patch(`/courses/lessons/${lesson.id}`, body);
      else await api.post(`/courses/modules/${moduleId}/lessons`, body);
      toast('Lektion gespeichert');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <Err error={f.error} />
      <div className="form-grid">
        <TextField label="Titel" required className="full" value={v.title} onChange={f.set('title')} error={f.errors.title} />
        <TextField label="Video-Link (optional)" value={v.video_url} onChange={f.set('video_url')} error={f.errors.video_url} placeholder="https://…" help="z. B. YouTube (nicht gelistet), Vimeo oder Loom" />
        <TextField label="Skool-Lektion (optional)" value={v.external_url} onChange={f.set('external_url')} error={f.errors.external_url} placeholder="https://www.skool.com/…" help="Nur ein Link – es gibt keine automatische Synchronisierung." />
        <TextField label="Dauer in Minuten" type="number" value={v.duration_min} onChange={f.set('duration_min')} error={f.errors.duration_min} />
      </div>
      <TextArea label="Beschreibung" value={v.summary} onChange={f.set('summary')} rows={3} />
      <TextArea label="Materialien (eine Zeile je Eintrag)" value={v.materials} onChange={f.set('materials')} rows={3} help="Bezeichnung oder Link (https://…), z. B. zu einem Dokument in Google Drive." />
      <TextArea label="Praxisaufgabe (optional)" value={v.practice_task} onChange={f.set('practice_task')} rows={2} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy || !v.title.trim()}>Speichern</button>
      </div>
    </form>
  );
}
