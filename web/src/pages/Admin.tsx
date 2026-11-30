import { Copy, Link2, Pencil, Plus, Upload } from 'lucide-react';
import { InviteLinkBox } from './Account';
import { useState } from 'react';
import { CAREER_LEVELS, ROLES } from '../../../shared/enums';
import { api } from '../api';
import { Alert, Badge, Card, ErrorBox, Modal, PageHeader, SelectField, Spinner, TextField, optionsFrom, useForm, useLoad, useToast } from '../components/ui';
import { fmtDateTime } from '../format';
import { useMetaCtx } from '../state';

const ENTITY: Record<string, string> = { contact: 'Kontakt', opportunity: 'Verkaufschance', appointment: 'Termin', task: 'Aufgabe', user: 'Zugang', team: 'Team', stage: 'Phase' };
const ACTION: Record<string, string> = { create: 'angelegt', update: 'geändert', archive: 'archiviert', unarchive: 'wiederhergestellt', status: 'Status geändert', complete: 'erledigt', reopen: 'wieder geöffnet', export: 'CSV-Export', import: 'CSV-Import' };

function UserForm({ initial, teams, users, onDone }: { initial?: any; teams: any[]; users: any[]; onDone: (invite?: { name: string; link: string; expires: string | null }) => void }) {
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
      if (isEdit) {
        await api.patch(`/admin/users/${initial.id}`, { ...body, active: v.active });
        toast('Zugang gespeichert');
        return onDone();
      }
      const r = await api.post('/admin/users', { ...body, email: v.email, password: v.password });
      toast('Zugang angelegt');
      onDone(r.link ? { name: v.name, link: r.link, expires: r.expires_at } : undefined);
    }).catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <div className="form-grid">
        <TextField label="Name" required value={v.name} onChange={f.set('name')} error={f.errors.name} />
        <TextField label="E-Mail (Login)" required type="email" value={v.email} onChange={f.set('email')} error={f.errors.email} help={isEdit ? 'Nicht änderbar.' : undefined} />
        <SelectField label="Rolle" value={v.role} onChange={f.set('role')} options={optionsFrom(ROLES)} help="Teamleiter sehen ihre gesamte Unterstruktur (über die Führungsperson)." />
        <SelectField label="Team (Mitgliedschaft)" value={v.team_id} onChange={f.set('team_id')} options={teams.map((t) => ({ value: t.id, label: t.name }))} placeholder="Kein Team" />
        <SelectField label="Zuständige Führungsperson" value={v.manager_id} onChange={f.set('manager_id')} error={f.errors.manager_id} placeholder="Keine (oberste Ebene)" options={users.filter((u) => u.active && u.role !== 'partner' && u.id !== initial?.id).map((u) => ({ value: u.id, label: u.name }))} help="Bestimmt Struktur und Sichtbarkeit für Führungskräfte. Wechsel werden protokolliert." />
        <SelectField label="Karrierestufe" value={v.career_level} onChange={f.set('career_level')} placeholder="Offen" options={optionsFrom(CAREER_LEVELS)} help="Rein beschreibend – ohne Einfluss auf Team oder Rechte." />
        {isEdit ? (
          <TextField label="Neues Passwort (optional)" type="password" value={v.password} onChange={f.set('password')} error={f.errors.password} help="Besser: in der Liste „Link erstellen“ – dann legt die Person ihr Passwort selbst fest." />
        ) : (
          <TextField label="Startpasswort (optional)" type="password" value={v.password} onChange={f.set('password')} error={f.errors.password} help="Empfohlen: leer lassen. Sie erhalten einen Einladungslink, über den die Person ihr Passwort selbst festlegt." />
        )}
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
      <SelectField label="Teamleitung" value={f.values.leader_id} onChange={f.set('leader_id')} options={leaders.map((u) => ({ value: u.id, label: u.name }))} placeholder="Keine" help="Teams dienen der Beschriftung und Filterung. Die Sichtbarkeit ergibt sich aus der zuständigen Führungsperson." />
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
  const [invite, setInvite] = useState<null | { name: string; link: string; expires: string | null }>(null);
  const done = (inv?: { name: string; link: string; expires: string | null }) => (setDlg(null), users.reload(), teams.reload(), reloadMeta(), inv && setInvite(inv));
  const makeLink = async (u: any) => {
    try {
      const r = await api.post(`/admin/users/${u.id}/invite`);
      setInvite({ name: u.name, link: r.link, expires: r.expires_at });
      users.reload();
    } catch (e: any) {
      toast(e.message);
    }
  };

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
      <PageHeader title="Verwaltung" subtitle="Zugänge, Struktur, Teams, Pipeline-Phasen und Änderungsprotokoll." />
      <div className="stack">
        <StructureImport onDone={() => (users.reload(), teams.reload(), reloadMeta())} />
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
                      <td>
                        {!u.active ? <Badge>Deaktiviert</Badge> : u.invite_pending ? <Badge tone="warn">Einladung offen</Badge> : <Badge tone="ok">Aktiv</Badge>}
                        {u.last_login && <div className="cell-sub">zuletzt {fmtDateTime(u.last_login)}</div>}
                      </td>
                      <td className="r nowrap">
                        {!!u.active && <button className="btn sm ghost" onClick={() => makeLink(u)} title={u.invite_pending ? 'Neuen Einladungslink erstellen' : 'Link zum Zurücksetzen des Passworts'}><Link2 size={14} /> {u.invite_pending ? 'Einladungslink' : 'Passwort-Link'}</button>}
                        <button className="icon-btn" aria-label={`${u.name} bearbeiten`} onClick={() => setDlg({ kind: 'user', item: u })}><Pencil size={15} /></button>
                      </td>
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

      <Modal title="Persönlicher Link" open={!!invite} onClose={() => setInvite(null)}>
        {invite && <InviteLinkBox name={invite.name} link={invite.link} expires={invite.expires} />}
      </Modal>
      <Modal title={dlg?.item ? 'Zugang bearbeiten' : 'Zugang anlegen'} open={dlg?.kind === 'user'} onClose={() => setDlg(null)} wide>
        {dlg?.kind === 'user' && teams.data && users.data && <UserForm initial={dlg.item} teams={teams.data.rows} users={users.data.rows} onDone={done} />}
      </Modal>
      <Modal title={dlg?.item ? 'Team bearbeiten' : 'Team anlegen'} open={dlg?.kind === 'team'} onClose={() => setDlg(null)}>
        {dlg?.kind === 'team' && users.data && <TeamForm initial={dlg.item} leaders={users.data.rows.filter((u: any) => u.active && u.role !== 'partner')} onDone={done} />}
      </Modal>
    </>
  );
}

/** Struktur per CSV anlegen: Vorschau mit Fehlerprüfung → Übernahme → persönliche Einladungslinks. */
function StructureImport({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [created, setCreated] = useState<any[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (commit: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post('/admin/users/import', { csv, commit });
      if (commit) {
        setCreated(r.created);
        setPreview(null);
        toast(`${r.created.length} Zugänge angelegt`);
        onDone();
      } else setPreview(r);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const copyAll = async () => {
    const text = (created ?? []).map((c) => `${c.name}: ${c.link}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast('Alle Links kopiert');
    } catch {
      toast('Kopieren nicht möglich – bitte einzeln kopieren');
    }
  };
  const STATUS: Record<string, any> = { neu: <Badge tone="ok">Wird angelegt</Badge>, vorhanden: <Badge>Bereits vorhanden</Badge>, fehler: <Badge tone="danger">Fehler</Badge> };
  return (
    <Card title="Struktur importieren" hint="CSV mit den Spalten Name; E-Mail; Rolle; Führungsperson (E-Mail); Karrierestufe; Team – Vorlage: vorlagen/struktur-import.csv">
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="field">
          <label htmlFor="struct-file">CSV-Datei</label>
          <input id="struct-file" type="file" accept=".csv,text/csv" onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setFileName(f.name);
            setPreview(null);
            setCreated(null);
            setCsv(await f.text());
          }} />
        </div>
        <button className="btn" disabled={!csv || busy} onClick={() => run(false)}><Upload size={15} /> Vorschau prüfen</button>
        {fileName && <span className="small muted">{fileName}</span>}
      </div>
      {error && <div style={{ marginTop: 10 }}><ErrorBox error={error} /></div>}
      {preview && (
        <div style={{ marginTop: 14 }}>
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="small">{preview.summary.total} Zeilen: <strong>{preview.summary.neu} neu</strong>, {preview.summary.vorhanden} vorhanden, {preview.summary.fehler} mit Fehlern</span>
            <div className="spacer" />
            <button className="btn gold" disabled={busy || preview.summary.fehler > 0 || preview.summary.neu === 0} onClick={() => run(true)}>{preview.summary.neu} Zugänge anlegen</button>
          </div>
          {preview.summary.fehler > 0 && <Alert tone="warn">Bitte die markierten Zeilen in der Datei korrigieren und erneut prüfen. Es wird erst übernommen, wenn alle Zeilen fehlerfrei sind.</Alert>}
          <div className="table-wrap" style={{ maxHeight: 380, marginTop: 8 }}>
            <table className="table">
              <thead><tr><th>Zeile</th><th>Name</th><th>E-Mail</th><th>Rolle</th><th>Führungsperson</th><th>Team</th><th>Ergebnis</th></tr></thead>
              <tbody>
                {preview.rows.map((r: any) => (
                  <tr key={r.line}>
                    <td className="num">{r.line}</td>
                    <td>{r.name}</td>
                    <td>{r.email}</td>
                    <td>{ROLES[r.role as keyof typeof ROLES] ?? '–'}</td>
                    <td>{r.managerEmail ?? '–'}</td>
                    <td>{r.team ?? '–'}</td>
                    <td>{STATUS[r.status]}{r.errors.length > 0 && <div className="cell-sub" style={{ color: 'var(--danger)' }}>{r.errors.join(' · ')}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {created && created.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <Alert tone="info">Jede Person erhält einen persönlichen Link (14 Tage gültig) und legt darüber ihr Passwort selbst fest. Das System verschickt nichts – bitte die Links persönlich weitergeben.</Alert>
          <div className="row" style={{ margin: '10px 0' }}><button className="btn sm" onClick={copyAll}><Copy size={14} /> Alle Links kopieren</button></div>
          <div className="table-wrap" style={{ maxHeight: 320 }}>
            <table className="table">
              <thead><tr><th>Name</th><th>E-Mail</th><th>Einladungslink</th></tr></thead>
              <tbody>
                {created.map((c) => (
                  <tr key={c.email}>
                    <td className="cell-title">{c.name}</td>
                    <td>{c.email}</td>
                    <td><input className="input" readOnly value={c.link} onFocus={(e) => e.target.select()} aria-label={`Link für ${c.name}`} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
}
