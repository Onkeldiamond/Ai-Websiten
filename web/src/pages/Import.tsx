import { Upload } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CONTACT_SOURCES } from '../../../shared/enums';
import { ApiError, api } from '../api';
import { Alert, Badge, Card, ErrorBox, PageHeader, SelectField, TextField, optionsFrom, useLoad, useToast } from '../components/ui';
import { useMeta } from '../state';

const STATUS: Record<string, { label: string; tone: any }> = {
  neu: { label: 'Wird angelegt', tone: 'ok' },
  dublette_vorhanden: { label: 'Bereits vorhanden – übersprungen', tone: 'warn' },
  dublette_in_datei: { label: 'Doppelt in Datei – übersprungen', tone: 'warn' },
  fehler: { label: 'Fehler – übersprungen', tone: 'danger' },
};

export function ImportPage() {
  const meta = useMeta();
  const toast = useToast();
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [owner, setOwner] = useState(String(meta.user.id));
  const [source, setSource] = useState('webinar');
  const [webinar, setWebinar] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  const [sp] = useSearchParams();
  const [webinarId, setWebinarId] = useState(sp.get('webinar') ?? '');
  const webinars = useLoad(() => api.get('/webinars'), []);
  const [registered, setRegistered] = useState<number | null>(null);
  const body = (commit: boolean) => ({ csv, commit, owner_id: Number(owner), default_source: source, webinar_origin: webinar || undefined, webinar_id: webinarId ? Number(webinarId) : undefined });
  const run = async (commit: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post('/import/contacts', body(commit));
      if (commit) {
        setDone(r.created);
        setRegistered(r.registered ?? null);
        setPreview(null);
        toast(`${r.created} Kontakte importiert`);
      } else setPreview(r);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Import fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setFileName(f.name);
    setPreview(null);
    setDone(null);
    setCsv(await f.text());
  };

  return (
    <>
      <PageHeader title="CSV-Import" subtitle="Zum Beispiel Webinar-Anmeldungen aus Google Sheets (Datei → Herunterladen → CSV)." />
      <div className="grid grid-main-side">
        <div className="stack">
          <Card title="1. Datei und Zuordnung">
            <div className="form">
              <div className="field">
                <label htmlFor="csv-file">CSV-Datei</label>
                <input id="csv-file" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
                {fileName && <span className="help">{fileName}</span>}
              </div>
              <div className="form-grid">
                {meta.user.role !== 'partner' && (
                  <SelectField label="Betreuung der neuen Kontakte" value={owner} onChange={setOwner} options={meta.users.filter((u) => u.active).map((u) => ({ value: u.id, label: u.name }))} />
                )}
                <SelectField label="Quelle (falls nicht in der Datei)" value={source} onChange={setSource} options={optionsFrom(CONTACT_SOURCES)} />
                <SelectField
                  label="Webinar zuordnen (optional)"
                  className="full"
                  value={webinarId}
                  onChange={(v) => {
                    setWebinarId(v);
                    const w = webinars.data?.rows.find((x: any) => String(x.id) === v);
                    if (w) setSource(w.kind === 'recruiting' ? 'karriere_webinar' : 'produkt_webinar');
                  }}
                  placeholder="– kein Webinar –"
                  options={(webinars.data?.rows ?? []).map((w: any) => ({ value: w.id, label: `${new Date(w.starts_at).toLocaleDateString('de-DE')} · ${w.title} (${w.kind === 'recruiting' ? 'Recruiting' : 'Produkt'})` }))}
                  help="Bekannte Personen werden nicht doppelt angelegt, aber als Anmeldung zu diesem Webinar ergänzt. Spalten „Live“ und „Bis zum Ende“ (ja/nein) werden übernommen."
                />
                {!webinarId && <TextField label="Webinar-Herkunft als Text (optional)" className="full" value={webinar} onChange={setWebinar} placeholder="z. B. Vermögen neu denken – 12.03." />}
              </div>
              <ErrorBox error={error} />
              <div className="form-actions">
                <button className="btn primary" disabled={!csv || busy} onClick={() => run(false)}><Upload size={16} /> Vorschau erstellen</button>
              </div>
            </div>
          </Card>

          {done !== null && (
            <Alert tone="info">
              <strong>{done} Kontakte importiert.</strong>{registered !== null && webinarId && <> {registered} Anmeldungen dem Webinar zugeordnet. <Link to={`/webinare/${webinarId}`}>Zum Webinar</Link> · </>}{' '}
              <Link to="/kontakte">Zu den Kontakten</Link>
            </Alert>
          )}

          {preview && (
            <Card
              title="2. Vorschau prüfen"
              hint={`${preview.summary.total} Zeilen: ${preview.summary.neu} neu, ${preview.summary.dublette_vorhanden + preview.summary.dublette_in_datei} Dubletten, ${preview.summary.fehler} fehlerhaft`}
              actions={<button className="btn gold" disabled={busy || preview.summary.neu === 0} onClick={() => run(true)}>{preview.summary.neu} Kontakte übernehmen</button>}
              flush
            >
              <div style={{ padding: '10px 18px', borderBottom: '1px solid var(--border)' }} className="small">
                <strong>Erkannte Spalten:</strong>{' '}
                {preview.recognized.map((r: any) => (
                  <span key={r.header} style={{ marginRight: 8 }}>{r.header} → {r.field ? <Badge tone="ok">{r.field}</Badge> : <Badge>ignoriert</Badge>}</span>
                ))}
              </div>
              <div className="table-wrap" style={{ maxHeight: 480 }}>
                <table className="table">
                  <thead><tr><th>Zeile</th><th>Name</th><th>E-Mail</th><th>Telefon</th><th>Gruppencode</th><th>Ergebnis</th></tr></thead>
                  <tbody>
                    {preview.rows.map((r: any) => (
                      <tr key={r.line}>
                        <td className="num">{r.line}</td>
                        <td>{`${r.data.first_name} ${r.data.last_name}`.trim() || '–'}</td>
                        <td>{r.data.email ?? '–'}</td>
                        <td>{r.data.phone ?? '–'}</td>
                        <td>{r.data.group_code ?? '–'}</td>
                        <td><Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>{r.errors.length > 0 && <div className="cell-sub">{r.errors.join(', ')}</div>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
        <Card title="Erwartetes Format">
          <p className="small" style={{ marginTop: 0 }}>Erste Zeile mit Spaltennamen, getrennt durch Semikolon oder Komma. Erkannt werden u. a.:</p>
          <ul className="small" style={{ paddingLeft: 18, margin: 0, lineHeight: 1.8 }}>
            <li><strong>Vorname</strong>, <strong>Nachname</strong> oder <strong>Name</strong></li>
            <li><strong>E-Mail</strong> und/oder <strong>Telefon</strong></li>
            <li>Gruppencode, Einladender, Webinar, Quelle</li>
            <li>Angemeldet am (TT.MM.JJJJ HH:MM) – wird als Anlagedatum übernommen</li>
          </ul>
          <p className="small muted">Die Vorschau speichert nichts. Bereits vorhandene E-Mail-Adressen werden übersprungen, nicht überschrieben. Bitte nur Kontakt- und Vertriebsdaten importieren, keine Bank- oder Ausweisdaten.</p>
        </Card>
      </div>
    </>
  );
}
