import { Download, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CONTACT_SOURCES } from '../../../shared/enums';
import { api, qs } from '../api';
import { ContactForm } from '../components/forms';
import { Badge, Card, Empty, ErrorBox, Modal, PageHeader, Spinner, useLoad } from '../components/ui';
import { fmtDate, fullName, relativeDays, todayYmd } from '../format';
import { useMeta } from '../state';

export function ContactsPage() {
  const meta = useMeta();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [term, setTerm] = useState(sp.get('q') ?? '');
  const [creating, setCreating] = useState(false);
  const filters = {
    q: sp.get('q') ?? '',
    status: sp.get('status') ?? 'active',
    source: sp.get('source') ?? '',
    origin: sp.get('origin') ?? '',
    owner_id: sp.get('owner_id') ?? '',
    team_id: sp.get('team_id') ?? '',
  };
  const setFilter = (k: string, v: string) => {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v);
    else n.delete(k);
    setSp(n, { replace: true });
  };
  useEffect(() => {
    const t = setTimeout(() => term !== filters.q && setFilter('q', term.trim()), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);
  const query = qs(filters);
  const { data, error } = useLoad(() => api.get<{ total: number; rows: any[] }>(`/contacts${query}`), [query]);
  const today = todayYmd();

  return (
    <>
      <PageHeader
        title="Kontakte"
        subtitle={data ? `${data.total} ${filters.status === 'archived' ? 'archivierte' : ''} Kontakte in Ihrem Bereich` : ' '}
        actions={
          <>
            <a className="btn" href={`/api/contacts/export.csv${query}`} download>
              <Download size={16} aria-hidden /> CSV exportieren
            </a>
            <button className="btn primary" onClick={() => setCreating(true)}>
              <Plus size={16} aria-hidden /> Kontakt anlegen
            </button>
          </>
        }
      />
      <div className="filterbar" role="search">
        <div className="field" style={{ flex: '1 1 260px' }}>
          <label htmlFor="c-search">Suche</label>
          <div style={{ position: 'relative' }}>
            <Search size={16} aria-hidden style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-3)' }} />
            <input id="c-search" className="input" style={{ paddingLeft: 32 }} placeholder="Name, E-Mail, Telefon, Gruppencode, Einladende" value={term} onChange={(e) => setTerm(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="c-status">Status</label>
          <select id="c-status" className="select" value={filters.status} onChange={(e) => setFilter('status', e.target.value === 'active' ? '' : e.target.value)}>
            <option value="active">Aktiv</option>
            <option value="archived">Archiviert</option>
            <option value="all">Alle</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="c-origin">Herkunft</label>
          <select id="c-origin" className="select" value={filters.origin} onChange={(e) => setFilter('origin', e.target.value)}>
            <option value="">Alle Leads</option>
            <option value="webinar">Webinar-Leads</option>
            <option value="produkt">aus Produkt-Webinaren</option>
            <option value="recruiting">aus Recruiting-Webinaren</option>
            <option value="other">Andere Leads</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="c-source">Quelle</label>
          <select id="c-source" className="select" value={filters.source} onChange={(e) => setFilter('source', e.target.value)}>
            <option value="">Alle</option>
            {Object.entries(CONTACT_SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {meta.users.length > 1 && (
          <div className="field">
            <label htmlFor="c-owner">Betreuung</label>
            <select id="c-owner" className="select" value={filters.owner_id} onChange={(e) => setFilter('owner_id', e.target.value)}>
              <option value="">Alle</option>
              {meta.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
        )}
        {meta.teams.length > 1 && (
          <div className="field">
            <label htmlFor="c-team">Team</label>
            <select id="c-team" className="select" value={filters.team_id} onChange={(e) => setFilter('team_id', e.target.value)}>
              <option value="">Alle</option>
              {meta.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        )}
      </div>
      <ErrorBox error={error} />
      <Card flush>
        {!data ? <Spinner /> : data.rows.length === 0 ? (
          <Empty title="Keine Kontakte gefunden">{filters.q ? 'Suchbegriff oder Filter anpassen.' : 'Legen Sie den ersten Kontakt an oder importieren Sie eine CSV-Datei.'}</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Telefon</th>
                  <th>Quelle / Herkunft</th>
                  <th>Betreuung</th>
                  <th>Status</th>
                  <th>Nächste Aufgabe</th>
                  <th>Eingang</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((c) => (
                  <tr key={c.id} className="clickable" onClick={() => nav(`/kontakte/${c.id}`)}>
                    <td>
                      <a className="cell-title" href={`/kontakte/${c.id}`} onClick={(e) => (e.preventDefault(), nav(`/kontakte/${c.id}`))}>{fullName(c)}</a>
                      <div className="cell-sub">{c.email ?? 'Keine E-Mail'}</div>
                      <div className="row" style={{ gap: 4, marginTop: 2 }}>
                        {c.duplicate_count > 0 && <Badge tone="warn">Mögliche Dublette</Badge>}
                        {c.archived_at && <Badge>Archiviert</Badge>}
                      </div>
                    </td>
                    <td className="nowrap">{c.phone ?? '–'}</td>
                    <td>
                      {CONTACT_SOURCES[c.source as keyof typeof CONTACT_SOURCES] ?? c.source}
                      {c.origin_webinar && (
                        <div style={{ marginTop: 2 }}>
                          <Badge tone={c.origin_webinar.endsWith('|recruiting') ? 'info' : 'gold'}>{c.origin_webinar.endsWith('|recruiting') ? 'Recruiting-Webinar' : 'Produkt-Webinar'}</Badge>
                        </div>
                      )}
                      {(c.group_code || c.inviter_name) && <div className="cell-sub">{[c.group_code, c.inviter_name && `über ${c.inviter_name}`].filter(Boolean).join(' · ')}</div>}
                    </td>
                    <td>
                      {c.owner_name}
                      <div className="cell-sub">{c.team_name ?? 'Kein Team'}</div>
                    </td>
                    <td>{c.status_stage ? <Badge tone={c.open_opportunities ? 'info' : undefined}>{c.status_stage}</Badge> : <span className="muted small">–</span>}</td>
                    <td className="nowrap">
                      {c.next_task_due ? <Badge tone={c.next_task_due < today ? 'danger' : c.next_task_due === today ? 'warn' : undefined}>{relativeDays(c.next_task_due, today)}</Badge> : <span className="muted">–</span>}
                    </td>
                    <td className="nowrap">{fmtDate(c.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Modal title="Kontakt anlegen" open={creating} onClose={() => setCreating(false)} wide>
        <ContactForm onCancel={() => setCreating(false)} onSaved={(c) => (setCreating(false), nav(`/kontakte/${c.id}`))} />
      </Modal>
    </>
  );
}
