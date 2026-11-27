import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { CAREER_LEVELS, ROLES } from '../../../shared/enums';
import { api } from '../api';
import { Badge, Card, ErrorBox, Modal, PageHeader, SelectField, Spinner, TextField, optionsFrom, useForm, useLoad, useToast } from '../components/ui';
import { fmtDateTime } from '../format';
import { useMetaCtx } from '../state';

const ENTITY: Record<string, string> = { contact: 'Kontakt', opportunity: 'Verkaufschance', appointment: 'Termin', task: 'Aufgabe', user: 'Zugang', team: 'Team', stage: 'Phase' };
const ACTION: Record<string, string> = { create: 'angelegt', update: 'geändert', archive: 'archiviert', unarchive: 'wiederhergestellt', status: 'Status geändert', complete: 'erledigt', reopen: 'wieder geöffnet', export: 'CSV-Export', import: 'CSV-Import' };

function UserForm({ initial, teams, users, onDone }: { initial?: any; teams: any[]; users: any[]; onDone: () => void }) {
  const toast = useToast();
  const isEdit = !!initial?.id;
  const f = useForm({
    name: initial?.name ?? '',
    email: initial?.email ?? '',
    role: initial?.role ?? 'partner',
    team_id: String(initial?.team_id ?? ''),
    manager_id: String(initial?.manager_id ?? ''),
    career_level: initial?.career_level ?? '',
    password: '',
    active: initial ? !!initial.active : true,
  });
  const v = f.values;
  const submit = () =>
    f.run(async () => {
      const body: any = { name: v.name, role: v.role, team_id: v.team_id ? Number(v.team_id) : null, manager_id: v.manager_id ? Number(v.manager_id) : null, career_level: v.career_level };
      if (v.password) body.password = v.password;
      if (isEdit) await api.patch(`/admin/users/${initial.id}`, { ...body, active: v.active });
      else await api.post('/admin/users', { ...body, email: v.email, password: v.password });
      toast(isEdit ? 'Zugang gespeichert' : 'Zugang angelegt');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <div className="form-grid">
        <TextField label="Name" required value={v.name} onChange={f.set('name')} error={f.errors.name} />
        <TextField label="E-Mail (Login)" required type="email" value={v.email} onChange={f.set('email')} error={f.errors.email} help={isEdit ? 'Nicht änderbar.' : undefined} />
        <SelectField label="Rolle" value={v.role} onChange={f.set('role')} options={optionsFrom(ROLES)} help="Teamleiter sehen die Teams, die ihnen als Leitung zugeordnet sind." />
        <SelectField label="Team (Mitgliedschaft)" value={v.team_id} onChange={f.set('team_id')} options={teams.map((t) => ({ value: t.id, label: t.name }))} placeholder="Kein Team" />
        <SelectField label="Zuständige Führungsperson" value={v.manager_id} onChange={f.set('manager_id')} error={f.errors.manager_id} placeholder="Keine (oberste Ebene)" options={users.filter((u) => u.active && u.role !== 'partner' && u.id !== initial?.id).map((u) => ({ value: u.id, label: u.name }))} help="Bestimmt Struktur und Sichtbarkeit für Führungskräfte. Wechsel werden protokolliert." />
        <SelectField label="Karrierestufe" value={v.career_level} onChange={f.set('career_level')} placeholder="Offen" options={optionsFrom(CAREER_LEVELS)} help="Rein beschreibend – ohne Einfluss auf Team oder Rechte." />
        <TextField label={isEdit ? 'Neues Passwort (optional)' : 'Startpasswort'} required={!isEdit} type="password" value={v.password} onChange={f.set('password')} error={f.errors.password} help="Mindestens 10 Zeichen. Persönlich übergeben, nicht per Chat." />
        {isEdit && (
          <label className="row" style={{ alignSelf: 'end', gap: 8 }}>
            <input type="checkbox" checked={v.active} onChange={(e) => f.set('active')(e.target.checked)} /> Zugang aktiv
          </label>
        )}
      </div>
      <div className="form-actions"><button className="btn primary" disabled={f.busy}>{isEdit ? 'Speichern' : 'Zugang anlegen'}</button></div>
    </form>
  );
}

function TeamForm({ initial, leaders, onDone }: { initial?: any; leaders: any[]; onDone: () => void }) {
  const toast = useToast();
  const f = useForm({ name: initial?.name ?? '', leader_id: String(initial?.leader_id ?? '') });
  const submit = () =>
    f.run(async () => {
      const body = { name: f.values.name, leader_id: f.values.leader_id ? Number(f.values.leader_id) : null };
      if (initial?.id) await api.patch(`/admin/teams/${initial.id}`, body);
      else await api.post('/admin/teams', body);
      toast('Team gespeichert');
      onDone();
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <TextField label="Teamname" required value={f.values.name} onChange={f.set('name')} error={f.errors.name} />
      <SelectField label="Teamleitung" value={f.values.leader_id} onChange={f.set('leader_id')} options={leaders.map((u) => ({ value: u.id, label: u.name }))} placeholder="Keine" help="Die Teamleitung sieht alle Datensätze dieses Teams." />
      <div className="form-actions"><button className="btn primary" disabled={f.busy}>Speichern</button></div>
    </form>
  );
}

export function AdminPage() {
  const { reload: reloadMeta } = useMetaCtx();
  const toast = useToast();
  const users = useLoad(() => api.get('/admin/users'), []);
  const teams = useLoad(() => api.get('/admin/teams'), []);
  const audit = useLoad(() => api.get('/admin/audit'), []);
  const stages = useLoad(() => api.get('/meta'), []);
  const [dlg, setDlg] = useState<null | { kind: 'user' | 'team'; item?: any }>(null);
  const [stageName, setStageName] = useState('');
  const done = () => (setDlg(null), users.reload(), teams.reload(), reloadMeta());

  const saveStage = async (s: any, patch: any) => {
    try {
      await api.patch(`/admin/stages/${s.id}`, patch);
      toast('Phase gespeichert');
    } catch (e: any) {
      toast(e.message);
    }
    stages.reload();
    reloadMeta();
  };
  const addStage = async () => {
    const maxOpen = Math.max(...stages.data.stages.filter((s: any) => s.kind === 'open').map((s: any) => s.sort_order));
    await api.post('/admin/stages', { name: stageName, sort_order: maxOpen + 1 });
    setStageName('');
    stages.reload();
    reloadMeta();
  };

  return (
    <>
      <PageHeader title="Verwaltung" subtitle="Zugänge, Teams, Pipeline-Phasen und Änderungsprotokoll." />
      <div className="stack">
        <Card title="Zugänge" actions={<button className="btn sm primary" onClick={() => setDlg({ kind: 'user' })}><Plus size={15} /> Zugang anlegen</button>} flush>
          {!users.data ? <Spinner /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Name</th><th>E-Mail</th><th>Rolle</th><th>Karrierestufe</th><th>Führungsperson</th><th>Team</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {users.data.rows.map((u: any) => (
                    <tr key={u.id}>
                      <td className="cell-title">{u.name}</td>
                      <td>{u.email}</td>
                      <td>{ROLES[u.role as keyof typeof ROLES]}</td>
                      <td>{u.career_level ? CAREER_LEVELS[u.career_level as keyof typeof CAREER_LEVELS] : '–'}</td>
                      <td>{u.manager_name ?? '–'}</td>
                      <td>{u.team_name ?? '–'}</td>
                      <td>{u.active ? <Badge tone="ok">Aktiv</Badge> : <Badge>Deaktiviert</Badge>}</td>
                      <td className="r"><button className="icon-btn" aria-label={`${u.name} bearbeiten`} onClick={() => setDlg({ kind: 'user', item: u })}><Pencil size={15} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="grid grid-2">
          <Card title="Teams" actions={<button className="btn sm" onClick={() => setDlg({ kind: 'team' })}><Plus size={15} /> Team</button>} flush>
            {!teams.data ? <Spinner /> : (
              <table className="table">
                <thead><tr><th>Team</th><th>Leitung</th><th className="r">Mitglieder</th><th /></tr></thead>
                <tbody>
                  {teams.data.rows.map((t: any) => (
                    <tr key={t.id}>
                      <td className="cell-title">{t.name}</td>
                      <td>{t.leader_name ?? '–'}</td>
                      <td className="r num">{t.members}</td>
                      <td className="r"><button className="icon-btn" aria-label={`${t.name} bearbeiten`} onClick={() => setDlg({ kind: 'team', item: t })}><Pencil size={15} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title="Pipeline-Phasen" hint="Namen und Reihenfolge sind anpassbar. „Abgeschlossen“ und „Verloren“ sind fest." flush>
            {!stages.data ? <Spinner /> : (
              <>
                <table className="table">
                  <thead><tr><th>Name</th><th>Reihenfolge</th><th>Art</th><th>Aktiv</th></tr></thead>
                  <tbody>
                    {stages.data.stages.map((s: any) => (
                      <tr key={s.id}>
                        <td><input className="input" aria-label="Phasenname" defaultValue={s.name} onBlur={(e) => e.target.value !== s.name && saveStage(s, { name: e.target.value })} /></td>
                        <td style={{ width: 90 }}><input className="input" aria-label="Reihenfolge" type="number" defaultValue={s.sort_order} onBlur={(e) => Number(e.target.value) !== s.sort_order && saveStage(s, { sort_order: Number(e.target.value) })} /></td>
                        <td>{s.kind === 'won' ? <Badge tone="ok">Gewonnen</Badge> : s.kind === 'lost' ? <Badge>Verloren</Badge> : s.marks_application ? <Badge tone="gold">Antrag</Badge> : <Badge tone="info">Offen</Badge>}</td>
                        <td><input type="checkbox" aria-label="Aktiv" checked={!!s.active} disabled={s.kind !== 'open'} onChange={(e) => saveStage(s, { active: e.target.checked })} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="row" style={{ padding: '12px 18px' }}>
                  <input className="input" style={{ flex: 1 }} placeholder="Neue offene Phase" aria-label="Neue Phase" value={stageName} onChange={(e) => setStageName(e.target.value)} />
                  <button className="btn sm" disabled={!stageName.trim()} onClick={addStage}>Hinzufügen</button>
                </div>
              </>
            )}
          </Card>
        </div>

        <Card title="Änderungsprotokoll" hint="Die letzten 300 Einträge" flush>
          {!audit.data ? <Spinner /> : (
            <div className="table-wrap" style={{ maxHeight: 420 }}>
              <table className="table">
                <thead><tr><th>Zeitpunkt</th><th>Person</th><th>Bereich</th><th>Aktion</th><th>Details</th></tr></thead>
                <tbody>
                  {audit.data.rows.map((a: any) => (
                    <tr key={a.id}>
                      <td className="nowrap">{fmtDateTime(a.created_at)}</td>
                      <td>{a.user_name ?? 'System'}</td>
                      <td>{ENTITY[a.entity] ?? a.entity} {a.entity_id && `#${a.entity_id}`}</td>
                      <td>{ACTION[a.action] ?? a.action}</td>
                      <td className="small muted" style={{ maxWidth: 420, overflowWrap: 'anywhere' }}>{a.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Modal title={dlg?.item ? 'Zugang bearbeiten' : 'Zugang anlegen'} open={dlg?.kind === 'user'} onClose={() => setDlg(null)} wide>
        {dlg?.kind === 'user' && teams.data && users.data && <UserForm initial={dlg.item} teams={teams.data.rows} users={users.data.rows} onDone={done} />}
      </Modal>
      <Modal title={dlg?.item ? 'Team bearbeiten' : 'Team anlegen'} open={dlg?.kind === 'team'} onClose={() => setDlg(null)}>
        {dlg?.kind === 'team' && users.data && <TeamForm initial={dlg.item} leaders={users.data.rows.filter((u: any) => u.active && u.role !== 'partner')} onDone={done} />}
      </Modal>
    </>
  );
}
