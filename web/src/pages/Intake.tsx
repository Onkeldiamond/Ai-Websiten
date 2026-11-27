import { FlaskConical, RefreshCcw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CONTACT_SOURCES, INTAKE_SOURCES } from '../../../shared/enums';
import { ApiError, api } from '../api';
import { Alert, Badge, Card, Empty, ErrorBox, Modal, PageHeader, Spinner, useLoad, useToast } from '../components/ui';
import { fmtDate, fmtDateTime } from '../format';

const srcLabel = (s: string) => CONTACT_SOURCES[s as keyof typeof CONTACT_SOURCES] ?? s;

export function IntakePage() {
  const nav = useNavigate();
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api.get('/intake'), []);
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  const simulate = async (mode: 'neu' | 'wiederholt') => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post('/intake/simulate', { mode, source: source || undefined });
      setResult(r);
      toast(r.outcome === 'neu_angelegt' ? 'Beispielanfrage angelegt' : 'Erneute Anmeldung zugeordnet');
      reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Simulation fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Eingang" subtitle="Alle eingehenden Anfragen und Anmeldungen an einem Ort – mit Herkunft, Zuteilung und erster Aufgabe." />
      <div className="stack">
        {data?.simulation_available && (
          <Card title="Beispielanfrage simulieren" hint="Simulation – es ist noch keine Webseite, Meta-Kampagne, Zoom oder Webinar-Plattform angebunden.">
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <div className="field">
                <label htmlFor="sim-src">Quelle</label>
                <select id="sim-src" className="select" value={source} onChange={(e) => setSource(e.target.value)}>
                  <option value="">Zufällig</option>
                  {INTAKE_SOURCES.map((s) => <option key={s} value={s}>{srcLabel(s)}</option>)}
                </select>
              </div>
              <button className="btn gold" disabled={busy} onClick={() => simulate('neu')}><Sparkles size={16} /> Beispielanfrage simulieren</button>
              <button className="btn" disabled={busy} onClick={() => simulate('wiederholt')} title="Eine bekannte Person meldet sich erneut zu einem Webinar an">
                <RefreshCcw size={16} /> Erneute Anmeldung simulieren
              </button>
            </div>
            <p className="small muted" style={{ marginBottom: 0 }}>
              Legt tatsächlich einen fiktiven Kontakt an, wendet die Zuteilungsregel an und erstellt eine erste Aufgabe. Eine erneute Anmeldung derselben E-Mail-Adresse erzeugt keinen zweiten Kontakt.
            </p>
            {err && <div style={{ marginTop: 10 }}><ErrorBox error={err} /></div>}
          </Card>
        )}

        <Card title="Zuteilungsregeln" hint="Nachvollziehbar und in jedem Eingang gespeichert">
          <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
            <li><strong>Einladende Person betreut</strong> (Empfehlung, Webinar mit Einladung). Ist sie noch in der Einarbeitung, übernimmt ihr Mentor – die Einladende bleibt vermerkt.</li>
            <li><strong>Karriere-Interessenten</strong> gehen an eine Führungskraft mit den wenigsten noch nicht kontaktierten Interessenten.</li>
            <li><strong>Sonst gleichmäßige Verteilung</strong> an Partner im Bereich mit den wenigsten noch nicht kontaktierten Interessenten (ohne Personen in Einarbeitung).</li>
            <li><strong>Bekannte E-Mail-Adresse</strong>: kein neuer Kontakt – der Eingang wird dem bestehenden Kontakt zugeordnet.</li>
          </ol>
        </Card>

        <ErrorBox error={error} />
        <Card title="Letzte Eingänge" flush>
          {!data ? <Spinner /> : data.rows.length === 0 ? <Empty title="Noch keine Eingänge" /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Eingang</th><th>Kontakt</th><th>Herkunft</th><th>Zuständig</th><th>Ergebnis</th></tr></thead>
                <tbody>
                  {data.rows.map((r: any) => (
                    <tr key={r.id} className="clickable" onClick={() => nav(`/kontakte/${r.contact_id}`)}>
                      <td className="nowrap">{fmtDateTime(r.received_at)}{r.is_simulated ? <div><Badge tone="gold"><FlaskConical size={11} /> Beispiel</Badge></div> : null}</td>
                      <td className="cell-title">{r.contact_name}</td>
                      <td>
                        {srcLabel(r.source)}
                        <div className="cell-sub">{[r.campaign, r.inviter_name && `eingeladen von ${r.inviter_name}`, r.group_code].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td>{r.assigned_name ?? '–'}</td>
                      <td>
                        {r.outcome === 'neu_angelegt' ? <Badge tone="ok">Neu angelegt</Badge> : <Badge tone="info">Bestehendem Kontakt zugeordnet</Badge>}
                        {r.rule && <div className="cell-sub" style={{ maxWidth: 380 }}>{r.rule}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Modal title={result?.outcome === 'neu_angelegt' ? 'Neue Anfrage verarbeitet' : 'Erneute Anmeldung erkannt'} open={!!result} onClose={() => setResult(null)}>
        {result && (
          <div className="form">
            <Alert tone="info">Simulation mit fiktiven Daten. Kontakt, Eingang und Aufgabe wurden tatsächlich gespeichert.</Alert>
            <div className="result-box">
              <dl className="dl">
                <dt>Kontakt</dt><dd><strong>{result.contact.first_name} {result.contact.last_name}</strong><div className="small muted">{result.contact.email}</div></dd>
                <dt>Herkunft</dt><dd>{srcLabel(result.contact.source)}{result.contact.inviter_name && ` · eingeladen von ${result.contact.inviter_name}`}{result.contact.group_code && ` · ${result.contact.group_code}`}</dd>
                <dt>Zuständig</dt><dd><strong>{result.contact.owner_name}</strong></dd>
                <dt>Regel</dt><dd>{result.rule}</dd>
                <dt>Aufgabe</dt><dd>{result.task.title} · fällig {fmtDate(result.task.due_date)}</dd>
              </dl>
            </div>
            <div className="form-actions">
              <button className="btn" onClick={() => setResult(null)}>Schließen</button>
              <Link className="btn primary" to={`/kontakte/${result.contact_id}`} onClick={() => setResult(null)}>Kontakt öffnen</Link>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
