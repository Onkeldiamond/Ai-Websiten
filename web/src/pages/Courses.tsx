import { ArrowLeft, Check, CheckCircle2, ExternalLink, FileText, PlayCircle } from 'lucide-react';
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
                <div className="mod">{m.title}</div>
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
        </nav>
        {current && (
          <div className="stack">
            <section className="card">
              <div className="card-body">
                {current.video_url ? (
                  <a className="btn" href={current.video_url} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Video öffnen</a>
                ) : (
                  <div className="video-placeholder" role="img" aria-label="Platzhalter für das Lektionsvideo">
                    <div>
                      <PlayCircle size={40} aria-hidden />
                      <strong>Videobereich – Beispiel</strong>
                      <span className="small">Hier erscheint später das Lektionsvideo ({current.duration_min} Min.) oder ein Link zur Skool-Lektion. Noch kein Medium hinterlegt.</span>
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
                      <li key={m} className="row" style={{ marginBottom: 6 }}><FileText size={16} color="var(--text-3)" aria-hidden /> {m} <Badge>noch keine Datei</Badge></li>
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
    </>
  );
}
