import { useState } from 'react';
import { Link } from 'react-router-dom';
import { APPOINTMENT_CHANNELS, APPOINTMENT_KINDS, APPOINTMENT_STATUS } from '../../../shared/enums';
import { api, qs } from '../api';
import { Badge, Card, Empty, ErrorBox, PageHeader, Spinner, useLoad, useToast } from '../components/ui';
import { fmtDateTime } from '../format';
import { useMeta } from '../state';

const VIEWS = { upcoming: 'Anstehend', past_open: 'Ergebnis fehlt', all: 'Alle' } as const;

export function AppointmentsPage() {
  const meta = useMeta();
  const toast = useToast();
  const [view, setView] = useState<keyof typeof VIEWS>('upcoming');
  const [owner, setOwner] = useState('');
  const [status, setStatus] = useState('');
  const query = qs({ view, owner_id: owner, status });
  const { data, error, reload } = useLoad(() => api.get<{ rows: any[] }>(`/appointments${query}`), [query]);

  const update = async (id: number, s: string) => {
    await api.patch(`/appointments/${id}`, { status: s });
    toast('Terminstatus gespeichert');
    reload();
  };

  return (
    <>
      <PageHeader title="Termine" subtitle="Gespräche erfassen und den Status pflegen. Neue Termine tragen Sie am Kontakt ein." />
      <div className="filterbar">
        <div className="field">
          <span className="small muted" style={{ fontWeight: 560 }} id="av">Ansicht</span>
          <div className="segmented" role="group" aria-labelledby="av">
            {Object.entries(VIEWS).map(([k, v]) => (
              <button key={k} aria-pressed={view === k} onClick={() => setView(k as keyof typeof VIEWS)}>{v}</button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="a-status">Status</label>
          <select id="a-status" className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Alle</option>
            {Object.entries(APPOINTMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {meta.users.length > 1 && (
          <div className="field">
            <label htmlFor="a-owner">Verantwortlich</label>
            <select id="a-owner" className="select" value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Alle</option>
              {meta.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
        )}
      </div>
      <ErrorBox error={error} />
      <Card flush>
        {!data ? <Spinner /> : data.rows.length === 0 ? (
          <Empty title={view === 'past_open' ? 'Alle vergangenen Termine haben ein Ergebnis' : 'Keine Termine'} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Zeitpunkt</th><th>Termin</th><th>Kontakt</th><th>Verantwortlich</th><th>Status</th></tr>
              </thead>
              <tbody>
                {data.rows.map((a) => (
                  <tr key={a.id}>
                    <td className="nowrap">{fmtDateTime(a.starts_at)}</td>
                    <td>
                      <div className="cell-title">{a.title}</div>
                      <div className="cell-sub">{APPOINTMENT_KINDS[a.kind as keyof typeof APPOINTMENT_KINDS]} · {APPOINTMENT_CHANNELS[a.channel as keyof typeof APPOINTMENT_CHANNELS]}</div>
                    </td>
                    <td><Link to={`/kontakte/${a.contact_id}`}>{a.contact_name}</Link></td>
                    <td>{a.owner_name}</td>
                    <td>
                      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <select className="select" style={{ minWidth: 170 }} aria-label={`Status von ${a.title} mit ${a.contact_name}`} value={a.status} onChange={(e) => update(a.id, e.target.value)}>
                          {Object.entries(APPOINTMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                        {a.confirmed_at && a.status !== 'bestaetigt' && <Badge tone="info">war bestätigt</Badge>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
