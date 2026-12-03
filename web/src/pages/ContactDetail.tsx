import { ArrowLeft, ArrowRightLeft, CalendarClock, Check, Inbox, Mail, MessageCircle, MessagesSquare, Pencil, Phone, StickyNote, Users, Video } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ACTIVITY_TYPES, APPOINTMENT_STATUS, ARCHIVE_REASONS, CONTACT_SOURCES, RECRUITING_STATUS, WEBINAR_KINDS } from '../../../shared/enums';
import { api } from '../api';
import { ActivityForm, AppointmentForm, ContactForm, ConversationForm, OpportunityForm, StageChangeDialog, StageSelect, TaskForm } from '../components/forms';
import { useMeta, type Stage } from '../state';
import { Alert, Badge, Card, Empty, ErrorBox, Modal, PageHeader, SelectField, Spinner, optionsFrom, useLoad, useToast } from '../components/ui';
import { fmtDate, fmtDateTime, fmtEur, fullName, relativeDays, todayYmd } from '../format';

const ACT_ICON: Record<string, ReactNode> = {
  notiz: <StickyNote size={14} />, anruf: <Phone size={14} />, whatsapp: <MessageCircle size={14} />, email: <Mail size={14} />,
  zoom: <Video size={14} />, treffen: <Users size={14} />, sonstiges: <StickyNote size={14} />, gespraech: <MessagesSquare size={14} />, eingang: <Inbox size={14} />,
};
const apptTone = (s: string) => (s === 'wahrgenommen' ? 'ok' : s === 'bestaetigt' ? 'info' : s === 'nicht_erschienen' ? 'danger' : s === 'abgesagt' ? undefined : 'warn');

type Dialog = null | 'edit' | 'archive' | 'opp' | 'appt' | 'task' | 'conversation' | { opp: any } | { appt: any };

export function ContactDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api.get(`/contacts/${id}`), [id]);
  const [tab, setTab] = useState<'verlauf' | 'chancen' | 'termine' | 'aufgaben'>('verlauf');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [recruit, setRecruit] = useState<{ status: string; user: string } | null>(null);
  const meta = useMeta();
  const [stageTarget, setStageTarget] = useState<{ opp: any; target: Stage } | null>(null);
  const stageBy = (key: string) => meta.stages.find((s) => s.key === key && s.active);
  const close = () => setDialog(null);
  const saved = () => (close(), reload());

  if (error) return <><PageHeader title="Kontakt" actions={<Link to="/kontakte" className="btn"><ArrowLeft size={16} /> Zur Liste</Link>} /><ErrorBox error={error} /></>;
  if (!data) return <Spinner />;
  const { contact: c, opportunities, appointments, tasks, activities, stageHistory, duplicates, inbound, webinars, partnerUser } = data;
  const rs = recruit ?? { status: c.recruiting_status ?? '', user: String(c.partner_user_id ?? '') };
  const saveRecruiting = async () => {
    await api.patch(`/contacts/${c.id}/recruiting`, { status: rs.status || null, partner_user_id: rs.status === 'partner_geworden' && rs.user ? Number(rs.user) : null });
    toast('Recruiting-Status gespeichert');
    setRecruit(null);
    reload();
  };
  const today = todayYmd();
  const openTasks = tasks.filter((t: any) => !t.completed_at);

  const timeline = [
    ...activities.map((a: any) => ({ at: a.occurred_at, icon: ACT_ICON[a.type], title: ACTIVITY_TYPES[a.type as keyof typeof ACTIVITY_TYPES], body: a.body, who: a.user_name, key: 'a' + a.id })),
    ...stageHistory.map((s: any) => ({
      at: s.changed_at, icon: <ArrowRightLeft size={14} />, key: 's' + s.id, who: s.changed_by_name,
      title: s.from_name ? `${s.opportunity_title}: ${s.from_name} → ${s.to_name}` : `${s.opportunity_title}: angelegt in „${s.to_name}“`,
      body: s.note && s.note !== 'Verkaufschance angelegt' ? s.note : null,
    })),
    ...appointments.map((a: any) => ({ at: a.starts_at, icon: <CalendarClock size={14} />, key: 't' + a.id, who: a.owner_name, title: `${a.title} (${APPOINTMENT_STATUS[a.status as keyof typeof APPOINTMENT_STATUS]})`, body: a.notes })),
    ...tasks.filter((t: any) => t.completed_at).map((t: any) => ({ at: t.completed_at, icon: <Check size={14} />, key: 'k' + t.id, who: t.assignee_name, title: `Aufgabe erledigt: ${t.title}`, body: null })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));

  const completeTask = async (t: any) => {
    await api.post(`/tasks/${t.id}/${t.completed_at ? 'reopen' : 'complete'}`);
    toast(t.completed_at ? 'Aufgabe wieder geöffnet' : 'Aufgabe erledigt');
    reload();
  };
  const setApptStatus = async (a: any, status: string) => {
    await api.patch(`/appointments/${a.id}`, { status });
    toast('Terminstatus gespeichert');
    reload();
  };
  const archive = async () => {
    await api.post(`/contacts/${c.id}/archive`, { reason: archiveReason });
    toast('Kontakt archiviert');
    saved();
  };
  const unarchive = async () => {
    await api.post(`/contacts/${c.id}/unarchive`);
    toast('Kontakt wiederhergestellt');
    reload();
  };

  const tabBtn = (k: typeof tab, label: string, count?: number) => (
    <button role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
      {label}
      {count !== undefined && <span className="count">{count}</span>}
    </button>
  );

  return (
    <>
      <div style={{ marginBottom: 10 }}>
        <Link to="/kontakte" className="small"><ArrowLeft size={13} style={{ verticalAlign: -2 }} /> Kontakte</Link>
      </div>
      <div className="detail-head" style={{ marginBottom: 18 }}>
        <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
          <div className="avatar" aria-hidden>{(c.first_name[0] ?? '') + (c.last_name?.[0] ?? '')}</div>
          <div>
            <h1>{fullName(c)}</h1>
            <div className="row" style={{ gap: 6, marginTop: 4 }}>
              <span className="muted">Betreut von {c.owner_name} · {c.team_name ?? 'kein Team'}{c.inviter_name && ` · eingeladen von ${c.inviter_name}`}</span>
              {(() => {
                const openOpp = opportunities.find((o: any) => o.stage_kind === 'open');
                return openOpp ? <Badge tone="info">Status: {openOpp.stage_name}</Badge> : opportunities.length ? <Badge>Kein offener Vorgang</Badge> : <Badge>Ohne Verkaufschance</Badge>;
              })()}
              {(() => {
                const t = openTasks[0];
                if (c.recruiting_status === 'partner_geworden') return <Badge tone="ok">Partner geworden</Badge>;
                if (t) return <Badge tone={t.due_date < today ? 'danger' : undefined}>Nächster Schritt: {t.title} · {relativeDays(t.due_date, today)}</Badge>;
                return c.archived_at ? null : <Badge tone="warn">Kein nächster Schritt geplant</Badge>;
              })()}
              {c.archived_at && <Badge>Archiviert: {ARCHIVE_REASONS[c.archive_reason as keyof typeof ARCHIVE_REASONS] ?? c.archive_reason}</Badge>}
              {duplicates.visible.length + duplicates.hiddenCount > 0 && <Badge tone="warn">Mögliche Dublette</Badge>}
            </div>
          </div>
        </div>
        <div className="page-actions">
          <button className="btn primary" onClick={() => setDialog('conversation')}><MessagesSquare size={15} /> Gespräch dokumentieren</button>
          <button className="btn" onClick={() => setDialog('task')}>Aufgabe anlegen</button>
          <button className="btn" onClick={() => setDialog('edit')}><Pencil size={15} /> Bearbeiten</button>
          {c.archived_at ? <button className="btn" onClick={unarchive}>Wiederherstellen</button> : <button className="btn danger" onClick={() => setDialog('archive')}>Archivieren</button>}
        </div>
      </div>

      <div className="grid grid-main-side">
        <section className="card">
          <div className="tabs" role="tablist" aria-label="Bereiche">
            {tabBtn('verlauf', 'Verlauf', timeline.length)}
            {tabBtn('chancen', 'Verkaufschancen', opportunities.length)}
            {tabBtn('termine', 'Termine', appointments.length)}
            {tabBtn('aufgaben', 'Aufgaben', openTasks.length)}
          </div>

          {tab === 'verlauf' && (
            <div role="tabpanel">
              <ActivityForm contactId={c.id} onSaved={reload} />
              {timeline.length === 0 ? <Empty title="Noch kein Verlauf" /> : (
                <ul className="timeline">
                  {timeline.map((e) => (
                    <li key={e.key}>
                      <div className="tl-icon" aria-hidden>{e.icon}</div>
                      <div>
                        <div><strong>{e.title}</strong></div>
                        {e.body && <div className="tl-body">{e.body}</div>}
                        <div className="tl-meta">{fmtDateTime(e.at)} · {e.who}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'chancen' && (
            <div role="tabpanel">
              <div className="card-head"><span className="muted small">Eine Person kann mehrere Verkaufschancen haben.</span><button className="btn sm primary" onClick={() => setDialog('opp')}>Verkaufschance anlegen</button></div>
              {opportunities.length === 0 ? <Empty title="Keine Verkaufschancen" /> : opportunities.map((o: any) => (
                <div className="list-item" key={o.id} style={{ flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                    <div className="cell-title">{o.title} {o.product && <span className="muted">· {o.product}</span>}</div>
                    <div className="cell-sub">
                      Verantwortlich: {o.owner_name}
                      {o.monthly_rate_cents != null && <> · Sparrate (Angabe): {fmtEur(o.monthly_rate_cents)}/Monat</>}
                      {o.application_submitted_at && <> · Antrag eingereicht: {fmtDate(o.application_submitted_at)}</>}
                      {o.won_at && <> · Abgeschlossen: {fmtDate(o.won_at)}</>}
                      {o.lost_at && <> · Verloren: {fmtDate(o.lost_at)} ({o.lost_reason})</>}
                    </div>
                    {o.next_step && (
                      <div className={'cell-sub'} style={{ marginTop: 4 }}>
                        Nächster Schritt: <strong>{o.next_step}</strong> {o.next_step_due && <Badge tone={o.next_step_due < today && o.stage_kind === 'open' ? 'danger' : undefined}>bis {fmtDate(o.next_step_due)}</Badge>}
                      </div>
                    )}
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    {o.stage_kind === 'open' && !o.application_submitted_at && stageBy('antrag') && (
                      <button className="btn sm" onClick={() => setStageTarget({ opp: o, target: stageBy('antrag')! })}>Antrag erfassen</button>
                    )}
                    {o.stage_kind === 'open' && stageBy('abgeschlossen') && (
                      <button className="btn sm" onClick={() => setStageTarget({ opp: o, target: stageBy('abgeschlossen')! })}>Abschluss dokumentieren</button>
                    )}
                    {o.stage_kind === 'open' && stageBy('verloren') && (
                      <button className="btn sm ghost" onClick={() => setStageTarget({ opp: o, target: stageBy('verloren')! })}>Verlust</button>
                    )}
                    <div style={{ width: 210 }}><StageSelect opp={o} onChanged={reload} /></div>
                    <button className="icon-btn" aria-label="Verkaufschance bearbeiten" onClick={() => setDialog({ opp: o })}><Pencil size={15} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'termine' && (
            <div role="tabpanel">
              <div className="card-head"><span className="muted small">Status direkt anpassen: bestätigt, wahrgenommen, nicht erschienen …</span><button className="btn sm primary" onClick={() => setDialog('appt')}>Termin eintragen</button></div>
              {appointments.length === 0 ? <Empty title="Keine Termine" /> : appointments.map((a: any) => {
                const past = a.starts_at < new Date().toISOString();
                return (
                  <div className="list-item" key={a.id} style={{ flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 240px' }}>
                      <div className="cell-title">{a.title}</div>
                      <div className="cell-sub">{fmtDateTime(a.starts_at)} · {a.owner_name}</div>
                      {past && ['geplant', 'bestaetigt'].includes(a.status) && <div className="small" style={{ color: 'var(--warn)', marginTop: 2 }}>Ergebnis noch nicht erfasst</div>}
                    </div>
                    <Badge tone={apptTone(a.status) as any}>{APPOINTMENT_STATUS[a.status as keyof typeof APPOINTMENT_STATUS]}</Badge>
                    <select className="select" style={{ width: 180 }} aria-label={`Status von ${a.title}`} value={a.status} onChange={(e) => setApptStatus(a, e.target.value)}>
                      {Object.entries(APPOINTMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <button className="icon-btn" aria-label="Termin bearbeiten" onClick={() => setDialog({ appt: a })}><Pencil size={15} /></button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'aufgaben' && (
            <div role="tabpanel">
              <div className="card-head"><span className="muted small">Interne Erinnerungen – es werden keine Nachrichten versendet.</span><button className="btn sm primary" onClick={() => setDialog('task')}>Aufgabe anlegen</button></div>
              {tasks.length === 0 ? <Empty title="Keine Aufgaben" /> : tasks.map((t: any) => (
                <div className="list-item" key={t.id}>
                  <button className={'check' + (t.completed_at ? ' done' : '')} onClick={() => completeTask(t)} aria-label={t.completed_at ? `„${t.title}“ wieder öffnen` : `„${t.title}“ als erledigt markieren`}>
                    {t.completed_at && <Check size={13} />}
                  </button>
                  <div style={{ flex: 1 }}>
                    <div className="cell-title" style={t.completed_at ? { textDecoration: 'line-through', color: 'var(--text-3)' } : undefined}>{t.title}</div>
                    <div className="cell-sub">{t.assignee_name}{t.details && ` · ${t.details}`}{t.completed_at && ` · erledigt ${fmtDate(t.completed_at)}`}</div>
                  </div>
                  {!t.completed_at && <Badge tone={t.due_date < today ? 'danger' : t.due_date === today ? 'warn' : undefined}>{fmtDate(t.due_date)} · {relativeDays(t.due_date, today)}</Badge>}
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="stack">
          {(c.recruiting_status || c.source === 'karriere_webinar') && (
            <Card title="Recruiting" hint="Interesse an einer Partnerschaft">
              <div className="form">
                <SelectField label="Status" value={rs.status} onChange={(v) => setRecruit({ ...rs, status: v })} placeholder="– kein Recruiting –" options={Object.entries(RECRUITING_STATUS).map(([value, label]) => ({ value, label }))} />
                {rs.status === 'partner_geworden' && (
                  <SelectField label="Zugang verknüpfen (optional)" value={rs.user} onChange={(v) => setRecruit({ ...rs, user: v })} placeholder="– noch kein Zugang –" options={meta.users.filter((u) => u.active).map((u) => ({ value: u.id, label: u.name }))} help="Wenn die Person bereits einen Zugang im Struktur Cockpit hat." />
                )}
                {partnerUser && !recruit && <div className="small">Zugang: <Link to={`/struktur/${partnerUser.id}`}>{partnerUser.name}</Link></div>}
                {recruit && <div className="form-actions"><button className="btn sm" onClick={() => setRecruit(null)}>Abbrechen</button><button className="btn sm primary" onClick={saveRecruiting}>Speichern</button></div>}
              </div>
            </Card>
          )}
          {webinars.length > 0 && (
            <Card title="Webinare" hint={`${webinars.length} Anmeldung${webinars.length > 1 ? 'en' : ''}`} flush>
              {webinars.map((w: any) => (
                <div className="list-item" key={w.id}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cell-title"><Link to={`/webinare/${w.webinar_id}`}>{w.title}</Link></div>
                    <div className="cell-sub">{WEBINAR_KINDS[w.kind as keyof typeof WEBINAR_KINDS]} · {fmtDate(w.starts_at)}{w.is_origin ? ' · hierüber gekommen' : ''}</div>
                    <div className="chips" style={{ marginTop: 4 }}>
                      {w.starts_at > new Date().toISOString() ? <Badge tone="info">angemeldet</Badge> : w.stayed_to_end ? <Badge tone="ok">bis zum Ende dabei</Badge> : w.attended ? <Badge>live dabei</Badge> : <Badge tone="warn">nicht erschienen</Badge>}
                    </div>
                  </div>
                </div>
              ))}
            </Card>
          )}
          <Card title="Stammdaten">
            <dl className="dl">
              <dt>E-Mail</dt><dd>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : '–'}</dd>
              <dt>Telefon</dt><dd>{c.phone ? <a href={`tel:${c.phone}`}>{c.phone}</a> : '–'}</dd>
              <dt>Quelle</dt><dd>{CONTACT_SOURCES[c.source as keyof typeof CONTACT_SOURCES] ?? c.source}</dd>
              <dt>Betreuung</dt><dd>{c.owner_name}</dd>
              <dt>Team</dt><dd>{c.team_name ?? '–'}</dd>
              <dt>Einladende Person</dt><dd>{c.inviter_name ?? '–'}</dd>
              <dt>Gruppencode</dt><dd>{c.group_code ?? '–'}</dd>
              <dt>Webinar</dt><dd>{c.webinar_origin ?? '–'}</dd>
              <dt>Eingegangen</dt><dd>{fmtDateTime(c.created_at)}<div className="small muted">von {c.created_by_name}</div></dd>
            </dl>
          </Card>
          {inbound.length > 0 && (
            <Card title="Eingänge" hint="Alle Anfragen und Anmeldungen dieser Person" flush>
              {inbound.map((i: any) => (
                <div className="list-item" key={i.id}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cell-title">{CONTACT_SOURCES[i.source as keyof typeof CONTACT_SOURCES] ?? i.source} {i.is_simulated ? <Badge tone="gold">Beispiel</Badge> : null}</div>
                    <div className="cell-sub">{fmtDateTime(i.received_at)}{i.inviter_name && ` · eingeladen von ${i.inviter_name}`}{i.group_code && ` · ${i.group_code}`}</div>
                    <div className="cell-sub">{i.outcome === 'neu_angelegt' ? 'Kontakt angelegt' : 'Erneute Anmeldung – zugeordnet'}{i.assigned_name && ` · zuständig: ${i.assigned_name}`}</div>
                  </div>
                </div>
              ))}
            </Card>
          )}
          {duplicates.visible.length + duplicates.hiddenCount > 0 && (
            <Card title="Mögliche Dubletten" hint="Keine automatische Zusammenführung">
              {duplicates.visible.map((d: any) => (
                <div key={d.id} style={{ marginBottom: 8 }}>
                  <Link to={`/kontakte/${d.id}`}>{d.name}</Link>
                  <div className="small muted">{d.match === 'email' ? 'Gleiche E-Mail' : 'Gleiche Telefonnummer'} · betreut von {d.owner_name}{d.archived && ' · archiviert'}</div>
                </div>
              ))}
              {duplicates.hiddenCount > 0 && <p className="small muted" style={{ margin: 0 }}>Zusätzlich {duplicates.hiddenCount} Eintrag/Einträge außerhalb Ihres Bereichs. Bitte mit der Teamleitung klären.</p>}
              <p className="small muted" style={{ marginBottom: 0 }}>Ist es dieselbe Person, den doppelten Eintrag mit Grund „Dublette“ archivieren. Er zählt dann nicht mehr in den Kennzahlen.</p>
            </Card>
          )}
        </div>
      </div>

      <Modal title={`Gespräch dokumentieren: ${fullName(c)}`} open={dialog === 'conversation'} onClose={close} wide>
        {dialog === 'conversation' && <ConversationForm contact={c} opportunities={opportunities} appointments={appointments} onCancel={close} onSaved={saved} />}
      </Modal>
      {stageTarget && <StageChangeDialog opp={stageTarget.opp} target={stageTarget.target} onClose={() => setStageTarget(null)} onDone={() => (setStageTarget(null), reload())} />}
      <Modal title="Kontakt bearbeiten" open={dialog === 'edit'} onClose={close} wide>
        <ContactForm initial={c} onCancel={close} onSaved={saved} />
      </Modal>
      <Modal title="Kontakt archivieren" open={dialog === 'archive'} onClose={close}>
        <div className="form">
          <Alert tone="info">Archivierte Kontakte bleiben mit ihrer Historie erhalten und können wiederhergestellt werden. „Testeintrag“ und „Dublette“ werden aus den Kennzahlen ausgeschlossen.</Alert>
          <SelectField label="Grund" required value={archiveReason} onChange={setArchiveReason} options={optionsFrom(ARCHIVE_REASONS)} placeholder="Bitte wählen" />
          <div className="form-actions">
            <button className="btn" onClick={close}>Abbrechen</button>
            <button className="btn primary" disabled={!archiveReason} onClick={archive}>Archivieren</button>
          </div>
        </div>
      </Modal>
      <Modal title="Verkaufschance anlegen" open={dialog === 'opp'} onClose={close}>
        <OpportunityForm contactId={c.id} onCancel={close} onSaved={saved} />
      </Modal>
      <Modal title="Verkaufschance bearbeiten" open={!!dialog && typeof dialog === 'object' && 'opp' in dialog} onClose={close}>
        {dialog && typeof dialog === 'object' && 'opp' in dialog && <OpportunityForm initial={dialog.opp} onCancel={close} onSaved={saved} />}
      </Modal>
      <Modal title="Termin eintragen" open={dialog === 'appt'} onClose={close}>
        <AppointmentForm contactId={c.id} opportunities={opportunities} onCancel={close} onSaved={saved} />
      </Modal>
      <Modal title="Termin bearbeiten" open={!!dialog && typeof dialog === 'object' && 'appt' in dialog} onClose={close}>
        {dialog && typeof dialog === 'object' && 'appt' in dialog && <AppointmentForm contactId={c.id} opportunities={opportunities} initial={dialog.appt} onCancel={close} onSaved={saved} />}
      </Modal>
      <Modal title="Aufgabe anlegen" open={dialog === 'task'} onClose={close}>
        <TaskForm contactId={c.id} opportunities={opportunities.filter((o: any) => o.stage_kind === 'open')} onCancel={close} onSaved={saved} />
      </Modal>
    </>
  );
}
