import { Check, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../api';
import { TaskForm } from '../components/forms';
import { Badge, Card, Empty, ErrorBox, Modal, PageHeader, Spinner, useLoad, useToast } from '../components/ui';
import { fmtDate, relativeDays } from '../format';
import { useMeta } from '../state';

const VIEWS = { open: 'Offen', overdue: 'Überfällig', upcoming: 'Nächste 7 Tage', done: 'Erledigt' } as const;

export function TasksPage() {
  const meta = useMeta();
  const toast = useToast();
  const [view, setView] = useState<keyof typeof VIEWS>('open');
  const [assignee, setAssignee] = useState('');
  const [editing, setEditing] = useState<any>(null);
  const query = qs({ view, assignee_id: assignee });
  const { data, error, reload } = useLoad(() => api.get<{ rows: any[]; today: string }>(`/tasks${query}`), [query]);
  const today = data?.today ?? '';

  const toggle = async (t: any) => {
    await api.post(`/tasks/${t.id}/${t.completed_at ? 'reopen' : 'complete'}`);
    toast(t.completed_at ? 'Aufgabe wieder geöffnet' : 'Aufgabe erledigt');
    reload();
  };

  return (
    <>
      <PageHeader
        title="Aufgaben"
        subtitle="Follow-ups und interne Erinnerungen. Es werden keine Nachrichten an Kunden versendet."
        actions={<button className="btn primary" onClick={() => setEditing({})}><Plus size={16} /> Aufgabe anlegen</button>}
      />
      <div className="filterbar">
        <div className="field">
          <span className="small muted" style={{ fontWeight: 560 }} id="tv">Ansicht</span>
          <div className="segmented" role="group" aria-labelledby="tv">
            {Object.entries(VIEWS).map(([k, v]) => (
              <button key={k} aria-pressed={view === k} onClick={() => setView(k as keyof typeof VIEWS)}>{v}</button>
            ))}
          </div>
        </div>
        {meta.users.length > 1 && (
          <div className="field">
            <label htmlFor="t-assignee">Zuständig</label>
            <select id="t-assignee" className="select" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">Alle</option>
              {meta.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
        )}
      </div>
      <ErrorBox error={error} />
      <Card flush>
        {!data ? <Spinner /> : data.rows.length === 0 ? <Empty title="Keine Aufgaben in dieser Ansicht" /> : data.rows.map((t) => (
          <div className="list-item" key={t.id}>
            <button className={'check' + (t.completed_at ? ' done' : '')} onClick={() => toggle(t)} aria-label={t.completed_at ? `„${t.title}“ wieder öffnen` : `„${t.title}“ als erledigt markieren`}>
              {t.completed_at && <Check size={13} />}
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="cell-title" style={t.completed_at ? { textDecoration: 'line-through', color: 'var(--text-3)' } : undefined}>{t.title}</div>
              <div className="cell-sub">
                {t.contact_id ? <Link to={`/kontakte/${t.contact_id}`}>{t.contact_name}</Link> : t.related_user_id ? <>Führung · Bezug: <Link to={`/struktur/${t.related_user_id}`}>{t.related_name}</Link></> : 'Ohne Kontakt'}
                {t.opportunity_title && ` · ${t.opportunity_title}`} · {t.assignee_name}
                {t.details && ` · ${t.details}`}
              </div>
            </div>
            {t.completed_at ? (
              <span className="small muted">erledigt {fmtDate(t.completed_at)}</span>
            ) : (
              <Badge tone={t.due_date < today ? 'danger' : t.due_date === today ? 'warn' : undefined}>{fmtDate(t.due_date)} · {relativeDays(t.due_date, today)}</Badge>
            )}
            {!t.completed_at && <button className="icon-btn" aria-label="Aufgabe bearbeiten" onClick={() => setEditing(t)}><Pencil size={15} /></button>}
          </div>
        ))}
      </Card>
      <Modal title={editing?.id ? 'Aufgabe bearbeiten' : 'Aufgabe anlegen'} open={!!editing} onClose={() => setEditing(null)}>
        {editing && <TaskForm initial={editing.id ? editing : undefined} onCancel={() => setEditing(null)} onSaved={() => (setEditing(null), reload())} />}
      </Modal>
    </>
  );
}
