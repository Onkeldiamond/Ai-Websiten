import { ArrowLeft, Pencil, Plus, Upload } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RECRUITING_STATUS, WEBINAR_KINDS } from '../../../shared/enums';
import { api } from '../api';
import { PeriodFilter, periodQs, SCOPE_LABELS, usePeriod } from '../components/PeriodFilter';
import { Alert, Badge, Card, Empty, ErrorBox, Modal, PageHeader, SelectField, Spinner, TextArea, TextField, useForm, useLoad, useToast } from '../components/ui';
import { fmtDate, fmtDateTime, fmtNum, fmtPct, toLocalInput } from '../format';
import { useMeta, userName } from '../state';

type Origin = 'produkt' | 'recruiting' | 'webinar' | 'other' | '';
const ORIGIN_ROWS: { origin: Origin; label: string; strong?: boolean }[] = [
  { origin: 'produkt', label: 'Aus Produkt-Webinaren' },
  { origin: 'recruiting', label: 'Aus Recruiting-Webinaren' },
  { origin: 'webinar', label: 'Webinar-Leads gesamt', strong: true },
  { origin: 'other', label: 'Andere Leads (Empfehlung, Webseite, Ads …)' },
  { origin: '', label: 'Alle Leads', strong: true },
];
const COLS = [
  { key: 'contacts_new', label: 'Neue Kontakte' },
  { key: 'contacts_contacted', label: 'Kontaktiert' },
  { key: 'appts_attended', label: 'Termine wahr­genommen' },
  { key: 'opps_application', label: 'Anträge' },
  { key: 'opps_won', label: 'Abschlüsse' },
  { key: 'recruits_won', label: 'Partner gewonnen' },
];

export function WebinarsPage() {
  const meta = useMeta();
  const nav = useNavigate();
  const partner = meta.user.role === 'partner';
  const [p, setP] = usePeriod(partner ? 'own' : 'structure', '90');
  const personId = p.person_id ? Number(p.person_id) : meta.user.id;
  const scope = partner ? 'own' : p.scope || 'structure';
  const base = { from: p.from, to: p.to, person_id: String(personId), scope };
  const q = periodQs(base);
  const compare = useLoad(
    () => Promise.all(ORIGIN_ROWS.map((r) => api.get(`/metrics/dashboard?${q}${r.origin ? `&origin=${r.origin}` : ''}`))),
    [q],
  );
  const list = useLoad(() => api.get('/webinars'), []);
  const [creating, setCreating] = useState(false);
  const drill = (key: string, origin: Origin) => nav(`/kennzahl/${key}?${q}${origin ? `&origin=${origin}` : ''}`);
  const rows: any[] = list.data?.rows ?? [];

  const table = (kind: 'produkt' | 'recruiting') => {
    const items = rows.filter((w) => w.kind === kind);
    if (!items.length) return <Empty title="Noch keine Webinare dieser Art" />;
    return (
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Webinar</th>
              <th className="r">Anmel&shy;dungen</th>
              <th className="r">Live dabei</th>
              <th className="r">Bis zum Ende</th>
              <th className="r">{kind === 'produkt' ? 'Neue Kontakte' : 'Neue Interes­senten'}</th>
              {kind === 'produkt' ? (
                <>
                  <th className="r">Termine wahr&shy;genommen</th>
                  <th className="r">Anträge</th>
                  <th className="r">Abschlüsse</th>
                </>
              ) : (
                <>
                  <th className="r">Kennenlern&shy;gespräche</th>
                  <th className="r">Partner geworden</th>
                </>
              )}
              <th>{kind === 'produkt' ? 'Abschluss­quote' : 'Partner­quote'}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((w) => (
              <tr key={w.id} className="clickable" onClick={() => nav(`/webinare/${w.id}`)}>
                <td>
                  <Link to={`/webinare/${w.id}`} className="cell-title" onClick={(e) => e.stopPropagation()}>{w.title}</Link>
                  <div className="cell-sub">{fmtDateTime(w.starts_at)} {!w.stats.past && <Badge tone="info">anstehend</Badge>}</div>
                </td>
                <td className="r num">{fmtNum(w.stats.registrations)}</td>
                <td className="r num">{w.stats.past ? <>{fmtNum(w.stats.attended)}<div className="delta">{fmtPct(w.stats.attendance_rate)}</div></> : '–'}</td>
                <td className="r num">{w.stats.past ? <>{fmtNum(w.stats.stayed)}<div className="delta">{fmtPct(w.stats.completion_rate)} der Live</div></> : '–'}</td>
                <td className="r num">{fmtNum(w.stats.new_contacts)}</td>
                {kind === 'produkt' ? (
                  <>
                    <td className="r num">{fmtNum(w.stats.met)}</td>
                    <td className="r num">{fmtNum(w.stats.applications)}</td>
                    <td className="r num"><strong>{fmtNum(w.stats.won)}</strong></td>
                  </>
                ) : (
                  <>
                    <td className="r num">{fmtNum(w.stats.talks)}</td>
                    <td className="r num"><strong>{fmtNum(w.stats.partners)}</strong></td>
                  </>
                )}
                <td className="num">
                  {w.stats.past ? (
                    <>
                      {fmtPct(w.stats.result_rate)}
                      <div className="delta">{kind === 'produkt' ? w.stats.won : w.stats.partners} von {w.stats.new_contacts}</div>
                    </>
                  ) : <span className="muted small">noch offen</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <>
      <PageHeader
        title="Webinare"
        subtitle="Webinar-Leads getrennt von anderen Leads – wie viele Kontakte, Abschlüsse und neue Partner aus Produkt- und Recruiting-Webinaren kommen."
        actions={
          <>
            <Link to="/import" className="btn"><Upload size={16} /> Teilnehmerliste importieren</Link>
            {meta.user.role === 'admin' && <button className="btn primary" onClick={() => setCreating(true)}><Plus size={16} /> Webinar anlegen</button>}
          </>
        }
      />
      <PeriodFilter value={p} onChange={setP} with90 />
      <div className="stack">
        <Card
          title="Webinar-Leads im Vergleich"
          hint={`${personId === meta.user.id ? 'Ich' : userName(meta, personId)} · ${SCOPE_LABELS[scope]} · ${fmtDate(p.from)} – ${fmtDate(p.to)} · jede Zahl nach ihrem eigenen Datum, Zahlen anklicken für die Datensätze`}
          flush
        >
          <ErrorBox error={compare.error} />
          {!compare.data ? <Spinner /> : (
            <div className="table-wrap">
              <table className="table perf">
                <thead>
                  <tr>
                    <th>Herkunft</th>
                    {COLS.map((c) => <th key={c.key} className="num">{c.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {ORIGIN_ROWS.map((r, i) => {
                    const v = Object.fromEntries(compare.data![i].metrics.map((m: any) => [m.key, m.value]));
                    return (
                      <tr key={r.label} className={r.strong ? 'total' : ''}>
                        <td>{r.label}</td>
                        {COLS.map((c) => (
                          <td key={c.key} className="num">
                            <button className="numbtn" onClick={() => drill(c.key, r.origin)} aria-label={`${r.label}, ${c.label}: Datensätze anzeigen`}>{fmtNum(v[c.key] ?? 0)}</button>
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Produkt-Webinare" hint="Ergebnisse der Kontakte, die über das jeweilige Webinar gekommen sind – seit dem Webinar bis heute" flush>
          {!list.data ? <Spinner /> : table('produkt')}
        </Card>
        <Card title="Recruiting-Webinare" hint="Interessenten für eine Partnerschaft und wie viele davon Partner geworden sind" flush>
          {!list.data ? <Spinner /> : table('recruiting')}
        </Card>

        <Alert tone="info">
          <strong>So wird gezählt:</strong> Ein Kontakt gehört zu dem Webinar, über das er <em>zuerst</em> gekommen ist. Meldet sich dieselbe Person zu einem weiteren Webinar an,
          entsteht kein neuer Kontakt; die Anmeldung erscheint dort unter „Anmeldungen“, Abschlüsse bleiben beim ersten Webinar. Quoten zeigen Zähler und Nenner; ohne Daten „Keine Daten“.
          Eine aktive Anbindung an Zoom oder das Anmeldeformular gibt es noch nicht – Teilnehmerlisten werden per CSV importiert oder je Person abgehakt.
        </Alert>
      </div>
      <Modal title="Webinar anlegen" open={creating} onClose={() => setCreating(false)}>
        {creating && <WebinarForm onDone={() => (setCreating(false), list.reload())} onCancel={() => setCreating(false)} />}
      </Modal>
    </>
  );
}

function WebinarForm({ initial, onDone, onCancel }: { initial?: any; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const d = new Date(Date.now() + 7 * 86400000);
  d.setHours(19, 0, 0, 0);
  const f = useForm({
    title: initial?.title ?? 'Vermögen neu denken',
    kind: initial?.kind ?? 'produkt',
    starts_at: toLocalInput(initial?.starts_at ?? d.toISOString()),
    group_code: initial?.group_code ?? '',
    notes: initial?.notes ?? '',
  });
  const v = f.values;
  const submit = () =>
    f.run(async () => {
      const body = { ...v, starts_at: new Date(v.starts_at).toISOString() };
      if (initial) await api.patch(`/webinars/${initial.id}`, body);
      else await api.post('/webinars', body);
      toast('Webinar gespeichert');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <TextField label="Titel" required value={v.title} onChange={f.set('title')} error={f.errors.title} />
      <div className="form-grid">
        <SelectField label="Art" value={v.kind} onChange={f.set('kind')} options={Object.entries(WEBINAR_KINDS).map(([value, label]) => ({ value, label }))} />
        <TextField label="Datum und Uhrzeit" type="datetime-local" required value={v.starts_at} onChange={f.set('starts_at')} error={f.errors.starts_at} />
        <TextField label="Gruppencode (optional)" value={v.group_code} onChange={f.set('group_code')} placeholder="z. B. VND-0312" />
      </div>
      <TextArea label="Notizen" value={v.notes} onChange={f.set('notes')} rows={2} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy}>Speichern</button>
      </div>
    </form>
  );
}

export function WebinarDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api.get(`/webinars/${id}`), [id]);
  const [editing, setEditing] = useState(false);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const { webinar: w, stats: s, registrations } = data;
  const produkt = w.kind === 'produkt';
  const toggle = async (r: any, field: 'attended' | 'stayed_to_end', value: boolean) => {
    await api.patch(`/webinars/registrations/${r.id}`, { [field]: value, ...(field === 'stayed_to_end' && value ? { attended: true } : {}) });
    toast('Teilnahme gespeichert');
    reload();
  };
  const tile = (label: string, value: number | string, sub?: string) => (
    <div className="kpi" style={{ cursor: 'default' }}>
      <span className="label">{label}</span>
      <span className="value">{value}</span>
      {sub && <span className="sub">{sub}</span>}
    </div>
  );
  return (
    <>
      <div style={{ marginBottom: 10 }}>
        <button className="btn ghost sm" onClick={() => nav(-1)}><ArrowLeft size={14} /> Zurück</button>
      </div>
      <PageHeader
        title={w.title}
        subtitle={<><Badge tone={produkt ? 'gold' : 'info'}>{w.kind_label}</Badge> {fmtDateTime(w.starts_at)}{w.group_code && ` · Gruppencode ${w.group_code}`}{!s.past && ' · anstehend'}</>}
        actions={
          <>
            <Link to={`/import?webinar=${w.id}`} className="btn"><Upload size={16} /> Teilnehmerliste importieren</Link>
            {data.can_edit && <button className="btn" onClick={() => setEditing(true)}><Pencil size={15} /> Bearbeiten</button>}
          </>
        }
      />
      <div className="stack">
        <div className="kpis">
          {tile('Anmeldungen', fmtNum(s.registrations))}
          {tile('Live dabei', s.past ? fmtNum(s.attended) : '–', s.past ? `Teilnahmequote ${fmtPct(s.attendance_rate)}` : 'findet noch statt')}
          {tile('Bis zum Ende', s.past ? fmtNum(s.stayed) : '–', s.past ? `${fmtPct(s.completion_rate)} der Live-Teilnehmer` : undefined)}
          {tile(produkt ? 'Neue Kontakte' : 'Neue Interessenten', fmtNum(s.new_contacts), 'über dieses Webinar gekommen')}
          {produkt ? (
            <>
              {tile('Termine wahrgenommen', fmtNum(s.met))}
              {tile('Anträge', fmtNum(s.applications))}
              {tile('Abschlüsse', fmtNum(s.won), `${fmtPct(s.result_rate)} · ${s.won} von ${s.new_contacts}`)}
            </>
          ) : (
            <>
              {tile('Kennenlerngespräche', fmtNum(s.talks))}
              {tile('Partner geworden', fmtNum(s.partners), `${fmtPct(s.result_rate)} · ${s.partners} von ${s.new_contacts}`)}
            </>
          )}
        </div>

        <Card title="Anmeldungen" hint="Teilnahme direkt abhaken · nur Kontakte aus Ihrem Bereich" flush>
          {registrations.length === 0 ? <Empty title="Noch keine Anmeldungen">Teilnehmerliste per CSV importieren oder Kontakte über den Eingang erfassen.</Empty> : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Person</th><th>Zuständig</th><th>Eingeladen von</th><th>Live</th><th>Bis Ende</th><th>Status</th><th>Ergebnis</th></tr>
                </thead>
                <tbody>
                  {registrations.map((r: any) => (
                    <tr key={r.id}>
                      <td>
                        <Link to={`/kontakte/${r.contact_id}`} className="cell-title">{r.contact_name}</Link>
                        <div className="cell-sub">
                          {r.is_origin ? 'über dieses Webinar gekommen' : 'bereits bekannter Kontakt'}
                          {r.registrations_total > 1 && ` · ${r.registrations_total} Webinar-Anmeldungen`}
                        </div>
                      </td>
                      <td>{r.owner_name}</td>
                      <td>{r.inviter_name ?? '–'}</td>
                      <td>
                        <input type="checkbox" aria-label={`${r.contact_name} live dabei`} checked={!!r.attended} disabled={!s.past} onChange={(e) => toggle(r, 'attended', e.target.checked)} />
                      </td>
                      <td>
                        <input type="checkbox" aria-label={`${r.contact_name} bis zum Ende`} checked={!!r.stayed_to_end} disabled={!s.past} onChange={(e) => toggle(r, 'stayed_to_end', e.target.checked)} />
                      </td>
                      <td>
                        {produkt
                          ? r.stage_name ? <Badge>{r.stage_name}</Badge> : <span className="muted small">ohne Verkaufschance</span>
                          : r.recruiting_status ? <Badge tone={r.recruiting_status === 'partner_geworden' ? 'ok' : undefined}>{RECRUITING_STATUS[r.recruiting_status as keyof typeof RECRUITING_STATUS]}</Badge> : <span className="muted small">–</span>}
                      </td>
                      <td>
                        <div className="chips">
                          {r.has_won ? <Badge tone="ok">Abschluss</Badge> : r.has_application ? <Badge tone="gold">Antrag</Badge> : null}
                          {r.recruiting_status === 'partner_geworden' && <Badge tone="ok">Partner</Badge>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
      <Modal title="Webinar bearbeiten" open={editing} onClose={() => setEditing(false)}>
        {editing && <WebinarForm initial={w} onDone={() => (setEditing(false), reload())} onCancel={() => setEditing(false)} />}
      </Modal>
    </>
  );
}
