import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { APPOINTMENT_STATUS, CONTACT_SOURCES } from '../../../shared/enums';
import { api } from '../api';
import { Badge, Card, Empty, ErrorBox, PageHeader, Spinner, useLoad } from '../components/ui';
import { fmtDate, fmtDateTime } from '../format';
import { userName, useMeta } from '../state';

/** Drilldown: die Datensätze hinter einer Kennzahl – identische Abfrage wie der Zählwert. */
export function MetricRecordsPage() {
  const { key } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const meta = useMeta();
  const q = sp.toString();
  const { data, error } = useLoad(() => api.get(`/metrics/records/${key}?${q}`), [key, q]);
  const m = data?.metric;
  const team = meta.teams.find((t) => t.id === Number(sp.get('team_id')))?.name;
  const owner = sp.get('owner_id') ? userName(meta, Number(sp.get('owner_id'))) : null;
  const originLabel = { webinar: 'Webinar-Leads', produkt: 'aus Produkt-Webinaren', recruiting: 'aus Recruiting-Webinaren', other: 'andere Leads' }[sp.get('origin') ?? ''] ?? null;
  const scopeLabel = { own: 'Eigene Leistung', team: 'Direktes Team', structure: 'Gesamte Unterstruktur' }[sp.get('scope') ?? ''] ?? null;
  const person = sp.get('person_id') ? userName(meta, Number(sp.get('person_id'))) : sp.get('scope') ? meta.user.name : null;

  return (
    <>
      <PageHeader
        title={m ? `${m.label}: ${data.rows.length}` : 'Kennzahl'}
        subtitle={
          m && (
            <>
              {m.kind === 'period' ? `Zeitraum ${fmtDate(data.period.from)} – ${fmtDate(data.period.to)}` : 'Stand heute'}
              {team && ` · ${team}`}
              {owner && ` · ${owner}`}
              {person && ` · ${person}`}{scopeLabel && ` – ${scopeLabel}`}{originLabel && ` · ${originLabel}`}
            </>
          )
        }
        actions={<button className="btn" onClick={() => nav(-1)}><ArrowLeft size={16} /> Zurück</button>}
      />
      <ErrorBox error={error} />
      {!data ? <Spinner /> : (
        <div className="stack">
          <div className="alert info" role="note">
            <div>
              <strong>Definition:</strong> {m.definition}
              <br />
              <strong>Gefiltert nach:</strong> {m.basis}. Es werden nur Datensätze aus Ihrem Berechtigungsbereich gezählt; als Testeintrag oder Dublette archivierte Kontakte sind ausgeschlossen.
            </div>
          </div>
          <Card flush>
            {data.rows.length === 0 ? <Empty title="Keine Datensätze">Für diese Auswahl gibt es keine passenden Einträge.</Empty> : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{m.entity === 'contact' ? 'Kontakt' : m.entity === 'task' ? 'Aufgabe' : m.entity === 'appointment' ? 'Termin' : m.entity === 'activity' ? 'Gespräch' : 'Verkaufschance'}</th>
                      <th>{m.entity === 'contact' ? 'E-Mail' : 'Kontakt'}</th>
                      <th>{m.entity === 'contact' ? 'Angelegt' : m.entity === 'task' ? 'Fällig' : m.entity === 'appointment' ? 'Termin' : 'Datum'}</th>
                      <th>{m.entity === 'opportunity' ? 'Phase' : m.entity === 'appointment' ? 'Status' : m.entity === 'contact' ? 'Quelle' : ''}</th>
                      <th>Verantwortlich</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r: any) => (
                      <tr key={r.id} className={r.contact_id ? 'clickable' : ''} onClick={() => r.contact_id && nav(`/kontakte/${r.contact_id}`)}>
                        <td className="cell-title">{r.contact_id ? <Link to={`/kontakte/${r.contact_id}`} onClick={(e) => e.stopPropagation()}>{r.title}</Link> : r.title}</td>
                        <td>{r.subtitle || '–'}</td>
                        <td className="nowrap">{m.entity === 'appointment' ? fmtDateTime(r.date) : fmtDate(r.date)}</td>
                        <td>
                          {r.stage_name && <Badge>{r.stage_name}</Badge>}
                          {r.status && <Badge>{APPOINTMENT_STATUS[r.status as keyof typeof APPOINTMENT_STATUS]}</Badge>}
                          {r.source && CONTACT_SOURCES[r.source as keyof typeof CONTACT_SOURCES]}
                        </td>
                        <td>{r.owner_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
