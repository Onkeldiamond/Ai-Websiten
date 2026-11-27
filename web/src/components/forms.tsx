import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ACTIVITY_TYPES,
  APPOINTMENT_CHANNELS,
  APPOINTMENT_KINDS,
  APPOINTMENT_STATUS,
  CONTACT_SOURCES,
  LOST_REASONS,
} from '../../../shared/enums';
import { ApiError, api } from '../api';
import { addDaysYmd, toLocalInput, todayYmd } from '../format';
import { activeStages, useMeta, type Stage } from '../state';
import { Alert, ErrorBox, Modal, SelectField, TextArea, TextField, optionsFrom, useForm, useToast } from './ui';

const ownerOptions = (m: ReturnType<typeof useMeta>) => m.users.filter((u) => u.active).map((u) => ({ value: u.id, label: u.name }));
const teamOptions = (m: ReturnType<typeof useMeta>) => m.teams.map((t) => ({ value: t.id, label: t.name }));

/* ---------------------------------------------------------------- Kontakt */
export function ContactForm({ initial, onSaved, onCancel }: { initial?: any; onSaved: (c: any) => void; onCancel: () => void }) {
  const meta = useMeta();
  const toast = useToast();
  const isEdit = !!initial?.id;
  const f = useForm({
    first_name: initial?.first_name ?? '',
    last_name: initial?.last_name ?? '',
    email: initial?.email ?? '',
    phone: initial?.phone ?? '',
    source: initial?.source ?? 'webinar',
    owner_id: String(initial?.owner_id ?? meta.user.id),
    team_id: initial ? String(initial.team_id ?? '') : '',
    inviter_name: initial?.inviter_name ?? '',
    group_code: initial?.group_code ?? '',
    webinar_origin: initial?.webinar_origin ?? '',
  });
  const [dups, setDups] = useState<any>(null);
  const v = f.values;

  const submit = (confirm = false) =>
    f
      .run(async () => {
        const body: any = { ...v, owner_id: Number(v.owner_id), confirm_duplicate: confirm };
        if (v.team_id === '') delete body.team_id;
        else body.team_id = Number(v.team_id);
        const saved = isEdit ? await api.patch(`/contacts/${initial.id}`, body) : await api.post('/contacts', body);
        toast(isEdit ? 'Kontakt gespeichert' : 'Kontakt angelegt');
        onSaved(saved);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 409) {
          setDups(e.details);
          f.setError(null);
        }
      });

  const canAssign = meta.user.role !== 'partner';
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit(false))} noValidate>
      <ErrorBox error={f.error} />
      {dups && (
        <Alert tone="warn">
          <strong>Mögliche Dublette.</strong>{' '}
          {dups.visible.length > 0 && (
            <>
              Gleiche Kontaktdaten bei:{' '}
              {dups.visible.map((d: any, i: number) => (
                <span key={d.id}>
                  {i > 0 && ', '}
                  <Link to={`/kontakte/${d.id}`} target="_blank">{d.name}</Link> ({d.match === 'email' ? 'gleiche E-Mail' : 'gleiche Telefonnummer'}, betreut von {d.owner_name}
                  {d.archived ? ', archiviert' : ''})
                </span>
              ))}
              .{' '}
            </>
          )}
          {dups.hiddenCount > 0 && <>Diese Daten sind bereits in einem anderen Bereich erfasst – bitte mit der Teamleitung klären. </>}
          <div className="row" style={{ marginTop: 8 }}>
            <button type="button" className="btn sm" onClick={() => submit(true)} disabled={f.busy}>Trotzdem speichern</button>
            <button type="button" className="btn sm ghost" onClick={() => setDups(null)}>Eingaben prüfen</button>
          </div>
        </Alert>
      )}
      <div className="form-grid">
        <TextField label="Vorname" required value={v.first_name} onChange={f.set('first_name')} error={f.errors.first_name} autoFocus />
        <TextField label="Nachname" value={v.last_name} onChange={f.set('last_name')} error={f.errors.last_name} />
        <TextField label="E-Mail" type="email" inputMode="email" value={v.email} onChange={f.set('email')} error={f.errors.email} help="Wird für die Dublettenprüfung normalisiert." />
        <TextField label="Telefon" type="tel" inputMode="tel" value={v.phone} onChange={f.set('phone')} error={f.errors.phone} />
        <SelectField label="Quelle" required value={v.source} onChange={f.set('source')} options={optionsFrom(CONTACT_SOURCES)} error={f.errors.source} />
        {canAssign ? (
          <SelectField label="Betreuung (verantwortlich)" required value={v.owner_id} onChange={f.set('owner_id')} options={ownerOptions(meta)} error={f.errors.owner_id} />
        ) : (
          <TextField label="Betreuung (verantwortlich)" value={meta.user.name} onChange={() => {}} help="Partner betreuen eigene Kontakte." />
        )}
        {canAssign && (
          <SelectField
            label="Team"
            value={v.team_id}
            onChange={f.set('team_id')}
            options={teamOptions(meta)}
            placeholder="Team der Betreuung übernehmen"
            error={f.errors.team_id}
            help="Teamzuordnung und Betreuung werden getrennt gespeichert."
          />
        )}
      </div>
      <fieldset className="group">
        <legend>Herkunft (optional)</legend>
        <div className="form-grid">
          <TextField label="Einladende Person" value={v.inviter_name} onChange={f.set('inviter_name')} error={f.errors.inviter_name} />
          <TextField label="Gruppencode" value={v.group_code} onChange={f.set('group_code')} error={f.errors.group_code} placeholder="z. B. GRP-NORD-01" />
          <TextField label="Webinar-Herkunft" className="full" value={v.webinar_origin} onChange={f.set('webinar_origin')} error={f.errors.webinar_origin} placeholder="z. B. Vermögen neu denken – Termin im März" />
        </div>
      </fieldset>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy}>{isEdit ? 'Speichern' : 'Kontakt anlegen'}</button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------- Verkaufschance */
export function OpportunityForm({ contactId, initial, onSaved, onCancel }: { contactId?: number; initial?: any; onSaved: () => void; onCancel: () => void }) {
  const meta = useMeta();
  const toast = useToast();
  const isEdit = !!initial?.id;
  const f = useForm({
    title: initial?.title ?? 'Edelmetall-Sparplan',
    product: initial?.product ?? '',
    owner_id: String(initial?.owner_id ?? ''),
    next_step: initial?.next_step ?? '',
    next_step_due: initial?.next_step_due ?? '',
    monthly_rate_eur: initial?.monthly_rate_cents != null ? String(initial.monthly_rate_cents / 100).replace('.', ',') : '',
  });
  const v = f.values;
  const submit = () =>
    f
      .run(async () => {
        const body: any = { ...v, monthly_rate_eur: v.monthly_rate_eur.replace(/\./g, '').replace(',', '.') };
        if (!v.owner_id) delete body.owner_id;
        else body.owner_id = Number(v.owner_id);
        if (isEdit) await api.patch(`/opportunities/${initial.id}`, body);
        else await api.post('/opportunities', { ...body, contact_id: contactId });
        toast(isEdit ? 'Verkaufschance gespeichert' : 'Verkaufschance angelegt');
        onSaved();
      })
      .catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <div className="form-grid">
        <TextField label="Bezeichnung" required value={v.title} onChange={f.set('title')} error={f.errors.title} className="full" />
        <TextField label="Produkt / Variante" value={v.product} onChange={f.set('product')} error={f.errors.product} placeholder="z. B. Sparplan Gold/Silber" />
        {meta.user.role !== 'partner' && (
          <SelectField label="Verantwortlich" value={v.owner_id} onChange={f.set('owner_id')} options={ownerOptions(meta)} placeholder="Betreuung des Kontakts" error={f.errors.owner_id} />
        )}
        <TextField label="Nächster Schritt" value={v.next_step} onChange={f.set('next_step')} error={f.errors.next_step} className="full" />
        <TextField label="Nächster Schritt bis" type="date" value={v.next_step_due} onChange={f.set('next_step_due')} error={f.errors.next_step_due} />
        <TextField
          label="Monatliche Sparrate (Angabe)"
          inputMode="decimal"
          value={v.monthly_rate_eur}
          onChange={f.set('monthly_rate_eur')}
          error={f.errors.monthly_rate_eur}
          help="Optionale Angabe in EUR. Kein Umsatz, keine Provision."
        />
      </div>
      {!isEdit && <p className="small muted" style={{ margin: 0 }}>Startet in der ersten Pipeline-Phase. Der Phasenwechsel wird protokolliert.</p>}
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy}>{isEdit ? 'Speichern' : 'Anlegen'}</button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------- Phasenwechsel */
export function StageChangeDialog({ opp, target, onClose, onDone }: { opp: any; target: Stage | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const f = useForm({ lost_reason: '', lost_reason_text: '', note: '', next_step: '', next_step_due: '' });
  const v = f.values;
  if (!target) return null;
  const isLost = target.kind === 'lost';
  const submit = () =>
    f
      .run(async () => {
        const lost_reason = v.lost_reason === 'sonstiges' ? v.lost_reason_text || 'Sonstiges' : (LOST_REASONS as any)[v.lost_reason];
        await api.post(`/opportunities/${opp.id}/stage`, {
          stage_id: target.id,
          lost_reason: isLost ? lost_reason : undefined,
          note: v.note,
          next_step: v.next_step,
          next_step_due: v.next_step_due,
        });
        toast(`Verschoben nach „${target.name}“`);
        onDone();
      })
      .catch(() => {});
  return (
    <Modal title={`„${opp.title}“ → ${target.name}`} open onClose={onClose}>
      <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
        <ErrorBox error={f.error} />
        {!!target.marks_application && (
          <Alert tone="info">„Antrag eingereicht“ ist noch kein Abschluss. Den tatsächlichen Abschluss dokumentieren Sie später separat. Eine optionale monatliche Sparrate tragen Sie über „Bearbeiten“ an der Verkaufschance ein.</Alert>
        )}
        {target.kind === 'won' && (
          <Alert tone="info">„Abgeschlossen“ dokumentiert einen tatsächlich zustande gekommenen Abschluss. Das System erteilt keine Freigaben und löst nichts automatisch aus.</Alert>
        )}
        {isLost && (
          <div className="form-grid">
            <SelectField label="Verlustgrund" required value={v.lost_reason} onChange={f.set('lost_reason')} options={optionsFrom(LOST_REASONS)} placeholder="Bitte wählen" error={f.errors.lost_reason} />
            {v.lost_reason === 'sonstiges' && <TextField label="Grund (Freitext)" value={v.lost_reason_text} onChange={f.set('lost_reason_text')} />}
          </div>
        )}
        <TextArea label="Kommentar zum Wechsel (optional)" value={v.note} onChange={f.set('note')} rows={2} />
        <div className="form-grid">
          <TextField label="Nächster Schritt" value={v.next_step} onChange={f.set('next_step')} help={isLost ? 'z. B. „In 6 Monaten erneut melden“' : undefined} />
          <TextField label="bis" type="date" value={v.next_step_due} onChange={f.set('next_step_due')} />
        </div>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Abbrechen</button>
          <button className="btn primary" disabled={f.busy || (isLost && !v.lost_reason)}>Phase wechseln</button>
        </div>
      </form>
    </Modal>
  );
}

/** Auswahlfeld für die Phase; öffnet den Dialog für Kommentar/Verlustgrund. */
export function StageSelect({ opp, onChanged, compact }: { opp: any; onChanged: () => void; compact?: boolean }) {
  const meta = useMeta();
  const [target, setTarget] = useState<Stage | null>(null);
  return (
    <>
      <select
        className={compact ? undefined : 'select'}
        aria-label={`Phase von ${opp.title}`}
        value={opp.stage_id}
        onChange={(e) => setTarget(meta.stages.find((s) => s.id === Number(e.target.value)) ?? null)}
        onClick={(e) => e.stopPropagation()}
      >
        {activeStages(meta).map((s) => (
          <option key={s.id} value={s.id}>{s.name}</option>
        ))}
      </select>
      <StageChangeDialog opp={opp} target={target} onClose={() => setTarget(null)} onDone={() => (setTarget(null), onChanged())} />
    </>
  );
}

/* ---------------------------------------------------------------- Termin */
export function AppointmentForm({ contactId, opportunities, initial, onSaved, onCancel }: { contactId: number; opportunities?: any[]; initial?: any; onSaved: () => void; onCancel: () => void }) {
  const meta = useMeta();
  const toast = useToast();
  const isEdit = !!initial?.id;
  const defaultStart = () => {
    const d = new Date(Date.now() + 86400000);
    d.setHours(18, 0, 0, 0);
    return toLocalInput(d.toISOString());
  };
  const f = useForm({
    title: initial?.title ?? 'Erstgespräch',
    kind: initial?.kind ?? 'erstgespraech',
    channel: initial?.channel ?? 'zoom',
    starts_at: initial ? toLocalInput(initial.starts_at) : defaultStart(),
    duration_min: String(initial?.duration_min ?? 45),
    status: initial?.status ?? 'geplant',
    opportunity_id: String(initial?.opportunity_id ?? opportunities?.find((o) => o.stage_kind === 'open')?.id ?? ''),
    owner_id: String(initial?.owner_id ?? ''),
    notes: initial?.notes ?? '',
  });
  const v = f.values;
  const submit = () =>
    f
      .run(async () => {
        const body: any = {
          ...v,
          starts_at: v.starts_at ? new Date(v.starts_at).toISOString() : '',
          duration_min: Number(v.duration_min),
          opportunity_id: v.opportunity_id ? Number(v.opportunity_id) : null,
        };
        if (!v.owner_id) delete body.owner_id;
        else body.owner_id = Number(v.owner_id);
        if (isEdit) await api.patch(`/appointments/${initial.id}`, body);
        else await api.post('/appointments', { ...body, contact_id: contactId });
        toast(isEdit ? 'Termin gespeichert' : 'Termin eingetragen');
        onSaved();
      })
      .catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <div className="form-grid">
        <TextField label="Titel" required value={v.title} onChange={f.set('title')} error={f.errors.title} className="full" />
        <TextField label="Datum und Uhrzeit" type="datetime-local" required value={v.starts_at} onChange={f.set('starts_at')} error={f.errors.starts_at} />
        <TextField label="Dauer (Minuten)" type="number" value={v.duration_min} onChange={f.set('duration_min')} error={f.errors.duration_min} />
        <SelectField label="Art" value={v.kind} onChange={f.set('kind')} options={optionsFrom(APPOINTMENT_KINDS)} />
        <SelectField label="Kanal" value={v.channel} onChange={f.set('channel')} options={optionsFrom(APPOINTMENT_CHANNELS)} />
        <SelectField label="Status" value={v.status} onChange={f.set('status')} options={optionsFrom(APPOINTMENT_STATUS)} />
        {opportunities && opportunities.length > 0 && (
          <SelectField label="Zu Verkaufschance" value={v.opportunity_id} onChange={f.set('opportunity_id')} options={opportunities.map((o) => ({ value: o.id, label: `${o.title} (${o.stage_name})` }))} placeholder="– keine –" />
        )}
        {meta.user.role !== 'partner' && (
          <SelectField label="Verantwortlich" value={v.owner_id} onChange={f.set('owner_id')} options={ownerOptions(meta)} placeholder="Betreuung des Kontakts" />
        )}
        <TextArea label="Notizen" value={v.notes} onChange={f.set('notes')} className="full" rows={2} />
      </div>
      <p className="small muted" style={{ margin: 0 }}>Es werden keine Einladungen oder Nachrichten versendet. Der Termin wird nur intern erfasst.</p>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy}>{isEdit ? 'Speichern' : 'Termin eintragen'}</button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------- Aufgabe */
export function TaskForm({ contactId, opportunities, initial, onSaved, onCancel }: { contactId?: number; opportunities?: any[]; initial?: any; onSaved: () => void; onCancel: () => void }) {
  const meta = useMeta();
  const toast = useToast();
  const isEdit = !!initial?.id;
  const f = useForm({
    title: initial?.title ?? '',
    details: initial?.details ?? '',
    due_date: initial?.due_date ?? addDaysYmd(todayYmd(), 1),
    assignee_id: String(initial?.assignee_id ?? ''),
    opportunity_id: String(initial?.opportunity_id ?? ''),
  });
  const v = f.values;
  const quick = [
    ['Heute', 0],
    ['Morgen', 1],
    ['In 3 Tagen', 3],
    ['In 1 Woche', 7],
  ] as const;
  const submit = () =>
    f
      .run(async () => {
        const body: any = { title: v.title, details: v.details, due_date: v.due_date };
        if (v.assignee_id) body.assignee_id = Number(v.assignee_id);
        if (isEdit) await api.patch(`/tasks/${initial.id}`, body);
        else await api.post('/tasks', { ...body, contact_id: contactId ?? null, opportunity_id: v.opportunity_id ? Number(v.opportunity_id) : null });
        toast(isEdit ? 'Aufgabe gespeichert' : 'Aufgabe angelegt');
        onSaved();
      })
      .catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <TextField label="Aufgabe" required value={v.title} onChange={f.set('title')} error={f.errors.title} autoFocus placeholder="z. B. Rückruf wegen offener Fragen" />
      <div className="form-grid">
        <div className="field">
          <TextField label="Fällig am" type="date" required value={v.due_date} onChange={f.set('due_date')} error={f.errors.due_date} />
          <div className="row" style={{ gap: 4 }}>
            {quick.map(([l, n]) => (
              <button type="button" key={l} className="btn sm ghost" onClick={() => f.set('due_date')(addDaysYmd(todayYmd(), n))}>{l}</button>
            ))}
          </div>
        </div>
        {meta.user.role !== 'partner' && (
          <SelectField label="Zuständig" value={v.assignee_id} onChange={f.set('assignee_id')} options={ownerOptions(meta)} placeholder={contactId ? 'Betreuung des Kontakts' : 'Ich selbst'} />
        )}
        {!isEdit && opportunities && opportunities.length > 0 && (
          <SelectField label="Zu Verkaufschance" value={v.opportunity_id} onChange={f.set('opportunity_id')} options={opportunities.map((o) => ({ value: o.id, label: o.title }))} placeholder="– keine –" />
        )}
      </div>
      <TextArea label="Details" value={v.details} onChange={f.set('details')} rows={2} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy}>{isEdit ? 'Speichern' : 'Aufgabe anlegen'}</button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------- Aktivität / Notiz */
export function ActivityForm({ contactId, onSaved }: { contactId: number; onSaved: () => void }) {
  const toast = useToast();
  const f = useForm({ type: 'notiz', body: '', occurred_at: '' });
  const v = f.values;
  const submit = () =>
    f
      .run(async () => {
        await api.post('/activities', { contact_id: contactId, type: v.type, body: v.body, occurred_at: v.occurred_at ? new Date(v.occurred_at).toISOString() : undefined });
        f.setValues({ type: v.type, body: '', occurred_at: '' });
        toast('Eintrag gespeichert');
        onSaved();
      })
      .catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
      <ErrorBox error={f.error} />
      <TextArea label="Notiz oder Gesprächsverlauf" value={v.body} onChange={f.set('body')} error={f.errors.body} rows={2} />
      <div className="row">
        <div style={{ width: 170 }}>
          <SelectField label="Art" value={v.type} onChange={f.set('type')} options={optionsFrom(ACTIVITY_TYPES).filter((o) => o.value !== 'eingang' && o.value !== 'gespraech')} />
        </div>
        <div style={{ width: 220 }}>
          <TextField label="Zeitpunkt (leer = jetzt)" type="datetime-local" value={v.occurred_at} onChange={f.set('occurred_at')} />
        </div>
        <div className="spacer" />
        <button className="btn primary" disabled={f.busy || !v.body.trim()} style={{ alignSelf: 'flex-end' }}>Eintragen</button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------- Gespräch dokumentieren */
export function ConversationForm({ contact, opportunities, appointments, onSaved, onCancel }: { contact: any; opportunities: any[]; appointments: any[]; onSaved: () => void; onCancel: () => void }) {
  const toast = useToast();
  const openOpps = opportunities.filter((o) => o.stage_kind === 'open');
  const openAppts = appointments.filter((a) => ['geplant', 'bestaetigt'].includes(a.status));
  const nearest = [...openAppts].sort((a, b) => Math.abs(Date.parse(a.starts_at) - Date.now()) - Math.abs(Date.parse(b.starts_at) - Date.now()))[0];
  const f = useForm({
    occurred_at: toLocalInput(new Date().toISOString()),
    summary: '',
    opportunity_id: String(openOpps[0]?.id ?? ''),
    appointment_id: String(nearest?.id ?? ''),
    move_stage: true,
    next_step: '',
    next_step_due: '',
    followup: true,
    followup_title: 'Nachfassen nach Gespräch',
    followup_due: addDaysYmd(todayYmd(), 2),
  });
  const v = f.values;
  const submit = () =>
    f
      .run(async () => {
        const r = await api.post('/activities/conversation', {
          contact_id: contact.id,
          occurred_at: v.occurred_at ? new Date(v.occurred_at).toISOString() : undefined,
          summary: v.summary,
          opportunity_id: v.opportunity_id ? Number(v.opportunity_id) : null,
          appointment_id: v.appointment_id ? Number(v.appointment_id) : null,
          move_stage: v.move_stage,
          next_step: v.next_step,
          next_step_due: v.next_step_due,
          followup_title: v.followup ? v.followup_title : '',
          followup_due: v.followup ? v.followup_due : '',
        });
        toast(r.stage_moved ? 'Gespräch dokumentiert – Phase aktualisiert' : 'Gespräch dokumentiert');
        onSaved();
      })
      .catch(() => {});
  return (
    <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <ErrorBox error={f.error} />
      <div className="form-grid">
        <TextField label="Datum und Uhrzeit" type="datetime-local" value={v.occurred_at} onChange={f.set('occurred_at')} />
        {openAppts.length > 0 && (
          <SelectField label="Zugehöriger Termin" value={v.appointment_id} onChange={f.set('appointment_id')} placeholder="– keiner –" options={openAppts.map((a) => ({ value: a.id, label: `${a.title}, ${new Date(a.starts_at).toLocaleDateString('de-DE')}` }))} help="Wird als „wahrgenommen“ markiert." />
        )}
      </div>
      <TextArea label="Gesprächszusammenfassung" required value={v.summary} onChange={f.set('summary')} error={f.errors.summary} rows={4} help="Ziele, Fragen und Vereinbarungen – keine Bank- oder Ausweisdaten." />
      {openOpps.length > 0 && (
        <div className="form-grid">
          <SelectField label="Verkaufschance" value={v.opportunity_id} onChange={f.set('opportunity_id')} placeholder="– keine –" options={openOpps.map((o) => ({ value: o.id, label: `${o.title} (${o.stage_name})` }))} />
          <label className="row" style={{ gap: 8, alignSelf: 'end', paddingBottom: 8 }}>
            <input type="checkbox" checked={v.move_stage} onChange={(e) => f.set('move_stage')(e.target.checked)} /> Phase auf „Gespräch durchgeführt“ setzen
          </label>
          <TextField label="Nächster Schritt" value={v.next_step} onChange={f.set('next_step')} />
          <TextField label="bis" type="date" value={v.next_step_due} onChange={f.set('next_step_due')} />
        </div>
      )}
      <fieldset className="group">
        <legend>Follow-up</legend>
        <label className="row" style={{ gap: 8, marginBottom: 8 }}>
          <input type="checkbox" checked={v.followup} onChange={(e) => f.set('followup')(e.target.checked)} /> Follow-up-Aufgabe anlegen
        </label>
        {v.followup && (
          <div className="form-grid">
            <TextField label="Aufgabe" value={v.followup_title} onChange={f.set('followup_title')} />
            <TextField label="Fällig am" type="date" value={v.followup_due} onChange={f.set('followup_due')} />
          </div>
        )}
      </fieldset>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary" disabled={f.busy || !v.summary.trim()}>Gespräch speichern</button>
      </div>
    </form>
  );
}
