import { Link } from 'react-router-dom';
import { api } from '../api';
import { Alert, Card, Empty, ErrorBox, PageHeader, Spinner, useLoad } from '../components/ui';
import { fmtDate, fullName } from '../format';

export function DuplicatesPage() {
  const { data, error } = useLoad(() => api.get('/duplicates'), []);
  return (
    <>
      <PageHeader title="Mögliche Dubletten" subtitle="Kontakte mit gleicher E-Mail-Adresse in Ihrem Bereich." />
      <ErrorBox error={error} />
      {!data ? <Spinner /> : (
        <div className="stack">
          <Alert tone="info">
            <strong>Regel:</strong> {data.rule} Prüfen Sie jeden Fall und archivieren Sie den überzähligen Eintrag mit dem Grund „Dublette“. Notizen bleiben am archivierten Eintrag erhalten.
          </Alert>
          {data.groups.length === 0 ? <Card><Empty title="Keine Dubletten gefunden" /></Card> : data.groups.map((g: any) => (
            <Card key={g.email} title={g.email} hint={`${g.contacts.length} Einträge`} flush>
              <table className="table">
                <thead><tr><th>Name</th><th>Geschrieben als</th><th>Telefon</th><th>Betreuung</th><th>Angelegt</th><th>Status</th></tr></thead>
                <tbody>
                  {g.contacts.map((c: any) => (
                    <tr key={c.id}>
                      <td><Link to={`/kontakte/${c.id}`} className="cell-title">{fullName(c)}</Link></td>
                      <td><code>{c.email}</code></td>
                      <td>{c.phone ?? '–'}</td>
                      <td>{c.owner_name}</td>
                      <td>{fmtDate(c.created_at)}</td>
                      <td>{c.archived_at ? 'Archiviert' : 'Aktiv'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
