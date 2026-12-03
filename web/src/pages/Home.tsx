import { ArrowRight, CalendarClock, GraduationCap, Inbox, Network } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { APPOINTMENT_STATUS, ONBOARDING_AREAS, ONBOARDING_KINDS, REVIEW_KINDS } from '../../../shared/enums';
import { api, qs } from '../api';
import { FunnelRow, HintBadges, PerfTable, RateTile, useDrill, type RateView } from '../components/metrics';
import { PeriodFilter, periodQs, SCOPE_LABELS, usePeriod } from '../components/PeriodFilter';
import { Badge, Card, Empty, ErrorBox, PageHeader, Spinner, useLoad, useToast } from '../components/ui';
import { fmtDate, fmtDateTime, fmtNum, fmtTime, fmtWeekday, relativeDays, todayYmd } from '../format';
import { useMeta, userName } from '../state';

export function HomePage() {
  const meta = useMeta();
  return meta.user.role === 'partner' ? <PartnerHome /> : <LeaderHome />;
}

/* ===================================================================== Tom & Teamleiter */
function LeaderHome() {
  const meta = useMeta();
  const nav = useNavigate();
  const toast = useToast();
  const isTom = meta.user.role === 'admin';
  const [p, setP] = usePeriod('structure');
  const personId = p.person_id ? Number(p.person_id) : meta.user.id;
  const scope = p.scope || 'structure';
  const q = periodQs({ from: p.from, to: p.to, person_id: String(personId), scope });
  const pq = periodQs({ from: p.from, to: p.to });
  const dash = useLoad(() => api.get(`/metrics/dashboard?${q}`), [q]);
  const web = useLoad(() => api.get(`/metrics/dashboard?${q}&origin=webinar`), [q]);
  const webV = Object.fromEntries((web.data?.metrics ?? []).map((m: any) => [m.key, m.value]));
  const me = useLoad(() => api.get(`/structure/people/${personId}?${pq}`), [personId, pq]);
  const tree = useLoad(() => api.get(`/structure?${pq}`), [pq]);
  const reviews = useLoad(() => api.get('/reviews'), []);
  const plans = useLoad(() => api.get('/onboarding/plans'), []);
  const tasks = useLoad(() => api.get(`/tasks${qs({ view: 'open', assignee_id: meta.user.id })}`), []);
  const drill = useDrill(p);

  const values = Object.fromEntries((dash.data?.metrics ?? []).map((m: any) => [m.key, m.value]));
  const previous = Object.fromEntries((dash.data?.metrics ?? []).map((m: any) => [m.key, m.previous]));
  const nodes: any[] = tree.data?.nodes ?? [];
  const support = nodes.filter((n) => n.id !== meta.user.id && n.hints.length).sort((a, b) => b.hints.filter((h: any) => h.tone === 'warn').length - a.hints.filter((h: any) => h.tone === 'warn').length);
  const direct = nodes.filter((n) => n.parent_id === meta.user.id);
  /** Personen mit Hinweisen in der Unterstruktur einer Person (inkl. ihr selbst). */
  const hintPeople = (id: number): number => {
    const own = nodes.find((x) => x.id === id)?.hints.length ? 1 : 0;
    return own + nodes.filter((x) => x.parent_id === id).reduce((s, x) => s + hintPeople(x.id), 0);
  };
  const myReviews = (reviews.data?.rows ?? []).filter((r: any) => r.status === 'geplant' && r.scheduled_at >= new Date().toISOString() && (r.leader_id === meta.user.id || isTom)).slice(0, 6);
  const leadTasks = (tasks.data?.rows ?? []).filter((t: any) => t.related_user_id);
  const today = todayYmd();
  const complete = async (id: number) => {
    await api.post(`/tasks/${id}/complete`);
    toast('Aufgabe erledigt');
    tasks.reload();
  };
  const personName = personId === meta.user.id ? 'Ihre' : `${userName(meta, personId)}:`;

  return (
    <>
      <PageHeader
        title={isTom ? 'Gesamtstruktur' : 'Mein Team'}
        subtitle={isTom ? 'Wie läuft meine Struktur – und wo braucht jemand Unterstützung?' : 'Ihre eigene Arbeit, Ihre Partner und Unterteams – und wo Sie unterstützen können.'}
        actions={
          <>
            <Link to="/struktur" className="btn"><Network size={16} /> Struktur öffnen</Link>
            <Link to="/eingang" className="btn primary"><Inbox size={16} /> Eingang</Link>
          </>
        }
      />
      {isTom && tree.data && nodes.length <= 1 && (
        <div style={{ marginBottom: 16 }}><Card title="Erste Schritte" hint="Diese Karte verschwindet, sobald Ihre Struktur angelegt ist.">
          <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 2 }}>
            <li><Link to="/verwaltung">Struktur importieren</Link> (Vorlage „struktur-import.csv“) oder einzelne Zugänge anlegen.</li>
            <li>Die persönlichen Einladungslinks an Ihre Teamleiter und Partner weitergeben.</li>
            <li>Unter <Link to="/kurse">Kurse</Link> Videos und Skool-Links in die Lektionen eintragen.</li>
            <li>Bestehende Interessenten über den <Link to="/import">CSV-Import</Link> übernehmen.</li>
            <li>Für neue Partner auf der Personenseite „Onboarding starten“.</li>
          </ol>
        </Card></div>
      )}
      <PeriodFilter value={p} onChange={setP} />
      <ErrorBox error={dash.error || me.error} />

      <div className="stack">
        <section>
          <div className="kpi-group-title">
            Vertriebsaktivitäten <span>{personName} {SCOPE_LABELS[scope]} · {fmtDate(p.from)} – {fmtDate(p.to)} · jede Zahl mit eigenem Datum, keine Kohorte</span>
          </div>
          {dash.data ? <FunnelRow values={values} previous={previous} onOpen={(k) => drill(k, personId, scope)} /> : <Spinner />}
        </section>

        {web.data && (
          <div className="card" style={{ padding: '12px 16px' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="small">
                <strong>Davon aus Webinaren:</strong>{' '}
                {fmtNum(webV.contacts_new)} neue Kontakte ({values.contacts_new ? Math.round((webV.contacts_new / values.contacts_new) * 100) : 0} %) ·{' '}
                {fmtNum(webV.opps_application)} Anträge · {fmtNum(webV.opps_won)} Abschlüsse · {fmtNum(webV.recruits_won)} neue Partner
              </div>
              <Link to="/webinare" className="btn sm">Webinare ansehen</Link>
            </div>
          </div>
        )}

        <div className="grid grid-main-side">
          <Card title="Wo braucht jemand Unterstützung?" hint="Beobachtbare Sachverhalte, Stand heute – keine Bewertung" flush>
            {!tree.data ? <Spinner /> : support.length === 0 ? <Empty title="Keine offenen Hinweise">In Ihrer Struktur ist aktuell alles nachgehalten.</Empty> : (
              <div className="support-list">
                {support.slice(0, 8).map((n) => (
                  <div className="list-item" key={n.id}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div>
                        <Link to={`/struktur/${n.id}`} className="person-name">{n.name}</Link>{' '}
                        <span className="person-meta">· {n.career_label ?? '–'} · {n.manager_id ? `bei ${userName(meta, n.manager_id)}` : ''}</span>
                      </div>
                      <div style={{ marginTop: 4 }}><HintBadges hints={n.hints} /></div>
                    </div>
                    <button className="btn sm" onClick={() => nav(`/struktur/${n.id}`)}>Öffnen <ArrowRight size={14} /></button>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <div className="stack">
            <Card title="Anstehende Reviews" hint={isTom ? 'In der gesamten Struktur' : 'Von Ihnen geführt'} flush>
              {!reviews.data ? <Spinner /> : myReviews.length === 0 ? <Empty title="Keine Reviews geplant" /> : myReviews.map((r: any) => (
                <div className="list-item" key={r.id}>
                  <div className="tl-icon"><CalendarClock size={15} aria-hidden /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cell-title"><Link to={`/struktur/${r.partner_id}`}>{r.partner_name}</Link></div>
                    <div className="cell-sub">{REVIEW_KINDS[r.kind as keyof typeof REVIEW_KINDS]} · {fmtWeekday(r.scheduled_at)}, {fmtTime(r.scheduled_at)} Uhr{isTom ? ` · mit ${r.leader_name}` : ''}</div>
                  </div>
                </div>
              ))}
            </Card>
            <Card title="Offene Führungsaufgaben" flush>
              {!tasks.data ? <Spinner /> : leadTasks.length === 0 ? <Empty title="Keine offenen Führungsaufgaben" /> : leadTasks.map((t: any) => (
                <div className="list-item" key={t.id}>
                  <button className="check" onClick={() => complete(t.id)} aria-label={`„${t.title}“ als erledigt markieren`} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cell-title">{t.title}</div>
                    <div className="cell-sub">Bezug: <Link to={`/struktur/${t.related_user_id}`}>{t.related_name}</Link></div>
                  </div>
                  <Badge tone={t.due_date < today ? 'danger' : t.due_date === today ? 'warn' : undefined}>{relativeDays(t.due_date, today)}</Badge>
                </div>
              ))}
            </Card>
          </div>
        </div>

        <Card title={isTom ? 'Meine Teams und direkten Partner' : 'Direkt zugeordnet'} hint="Werte jeweils für die gesamte Unterstruktur der Person im gewählten Zeitraum" flush>
          {!tree.data ? <Spinner /> : direct.length === 0 ? <Empty title="Keine direkt zugeordneten Personen" /> : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Person</th>
                    <th className="r">Unter&shy;struktur</th>
                    <th className="r">Neue Interes&shy;senten</th>
                    <th className="r">Termine wahr&shy;genommen</th>
                    <th className="r">Gespräche</th>
                    <th className="r">Anträge</th>
                    <th className="r">Abschlüsse</th>
                    <th>Unterstützung</th>
                  </tr>
                </thead>
                <tbody>
                  {direct.map((n) => (
                    <tr key={n.id} className="clickable" onClick={() => nav(`/struktur/${n.id}`)}>
                      <td>
                        <Link to={`/struktur/${n.id}`} className="cell-title" onClick={(e) => e.stopPropagation()}>{n.name}</Link>
                        {n.role === 'teamleiter' && <span className="leader-pill">führt {n.direct_count}</span>}
                        <div className="cell-sub">{n.career_label ?? '–'}{n.team_name ? ` · ${n.team_name}` : ''}</div>
                      </td>
                      <td className="r num">{n.structure_count ? `${n.structure_count} Pers.` : '–'}</td>
                      <td className="r num">{fmtNum(n.total.contacts_new)}</td>
                      <td className="r num">{fmtNum(n.total.appts_attended)}</td>
                      <td className="r num">{fmtNum(n.total.conversations)}</td>
                      <td className="r num">{fmtNum(n.total.opps_application)}</td>
                      <td className="r num">{fmtNum(n.total.opps_won)}</td>
                      <td>{(() => { const c = hintPeople(n.id); return c ? <Badge tone="warn">{c === 1 ? '1 Person' : `${c} Personen`} mit Hinweisen</Badge> : <span className="muted small">–</span>; })()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="stack">
          <Card title={personId === meta.user.id ? 'Eigene Leistung und Teamleistung' : `Leistung: ${userName(meta, personId)}`} hint="Eigene Ergebnisse getrennt vom Team – Zahlen anklicken für die Datensätze" flush>
            {me.data?.performance ? <PerfTable perf={me.data.performance} personId={personId} period={p} /> : <Spinner />}
          </Card>
          <Card title="Neue Partner in Einarbeitung" actions={<Link to="/onboarding" className="btn sm">Alle ansehen</Link>} flush>
            {!plans.data ? <Spinner /> : plans.data.rows.length === 0 ? <Empty title="Aktuell keine Einarbeitung" /> : plans.data.rows.map((r: any) => (
              <div className="list-item" key={r.plan.id}>
                <div className="tl-icon"><GraduationCap size={15} aria-hidden /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="cell-title"><Link to={`/onboarding/${r.plan.user_id}`}>{r.plan.user_name}</Link> <span className="person-meta">· seit {fmtDate(r.plan.start_date)} · Mentor {r.plan.mentor_name}</span></div>
                  <div className="cell-sub">
                    Lerninhalte {r.progress.lessons_done}/{r.progress.lessons} · Praxis durchgeführt {r.progress.practice_done}/{r.progress.practice} · überprüft {r.progress.verified}/{r.progress.practice}
                  </div>
                  <div className="chips" style={{ marginTop: 4 }}>
                    {r.waiting.length > 0 && <Badge tone="info">{r.waiting.length} wartet auf Feedback</Badge>}
                    {r.progress.overdue > 0 && <Badge tone="warn">{r.progress.overdue} überfällig</Badge>}
                    {r.nextReview ? <Badge>Review {fmtDate(r.nextReview.scheduled_at)}</Badge> : <Badge tone="warn">Kein Review geplant</Badge>}
                  </div>
                </div>
              </div>
            ))}
          </Card>
        </div>

        <section>
          <div className="kpi-group-title">Quoten <span>Zähler und Nenner anklicken · Definitionen unter „Auswertung“</span></div>
          <div className="rates">{(dash.data?.rates ?? []).map((r: RateView) => <RateTile key={r.key} r={r} onOpen={(k) => drill(k, personId, scope)} />)}</div>
        </section>
      </div>
    </>
  );
}

/* ===================================================================== Vertriebspartner */
function PartnerHome() {
  const meta = useMeta();
  const nav = useNavigate();
  const toast = useToast();
  const today = todayYmd();
  const month = { from: today.slice(0, 8) + '01', to: today };
  const tasks = useLoad(() => api.get('/tasks?view=open'), []);
  const appts = useLoad(() => api.get('/appointments?view=upcoming'), []);
  const opps = useLoad(() => api.get('/opportunities?closed_days=0'), []);
  const onb = useLoad(() => api.get('/onboarding/me'), []);
  const dash = useLoad(() => api.get(`/metrics/dashboard?${periodQs({ ...month, scope: 'own' })}`), []);
  const drill = useDrill(month);

  const complete = async (id: number) => {
    await api.post(`/tasks/${id}/complete`);
    toast('Aufgabe erledigt');
    tasks.reload();
  };
  const detail = onb.data?.detail;
  const openSteps = (detail?.items ?? []).filter((i: any) => !i.completed_at).sort((a: any, b: any) => (a.due_date ?? '9') < (b.due_date ?? '9') ? -1 : 1);
  const dueTasks = (tasks.data?.rows ?? []).filter((t: any) => t.due_date <= today);
  const laterTasks = (tasks.data?.rows ?? []).filter((t: any) => t.due_date > today).slice(0, 4);
  const berlinDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date(iso));
  const todayAppts = (appts.data?.rows ?? []).filter((a: any) => berlinDay(a.starts_at) <= today);
  const values = Object.fromEntries((dash.data?.metrics ?? []).map((m: any) => [m.key, m.value]));
  const myOpps = (opps.data?.rows ?? []).filter((o: any) => o.stage_kind === 'open');

  return (
    <>
      <PageHeader
        title="Mein Tag"
        subtitle={`Guten Tag, ${meta.user.name.split(' ')[0]}. Was mache ich als Nächstes?`}
        actions={<Link to="/kontakte" className="btn">Meine Kontakte</Link>}
      />
      <div className="stack">
        <Card title="Als Nächstes" hint="Überfällige und heutige Aufgaben, heutige Termine und der nächste Lernschritt" flush>
          {!tasks.data || !appts.data ? <Spinner /> : dueTasks.length + todayAppts.length + Math.min(openSteps.length, 1) === 0 ? (
            <Empty title="Für heute ist alles erledigt">Schauen Sie in Ihre kommenden Aufgaben oder Ihren Lernplan.</Empty>
          ) : (
            <>
              {dueTasks.map((t: any) => (
                <div className="list-item" key={'t' + t.id}>
                  <button className="check" onClick={() => complete(t.id)} aria-label={`„${t.title}“ als erledigt markieren`} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cell-title">{t.title}</div>
                    <div className="cell-sub">{t.contact_id ? <Link to={`/kontakte/${t.contact_id}`}>{t.contact_name}</Link> : t.related_name ? `Vereinbart mit Führungskraft` : 'Ohne Kontakt'}</div>
                  </div>
                  <Badge tone={t.due_date < today ? 'danger' : 'warn'}>{relativeDays(t.due_date, today)}</Badge>
                  {t.contact_id && <button className="btn sm" onClick={() => nav(`/kontakte/${t.contact_id}`)}>Kontakt öffnen</button>}
                </div>
              ))}
              {todayAppts.map((a: any) => (
                <div className="list-item" key={'a' + a.id}>
                  <div className="tl-icon"><CalendarClock size={15} aria-hidden /></div>
                  <div style={{ flex: 1 }}>
                    <div className="cell-title">{a.title} · <Link to={`/kontakte/${a.contact_id}`}>{a.contact_name}</Link></div>
                    <div className="cell-sub">Heute, {fmtTime(a.starts_at)} Uhr · {APPOINTMENT_STATUS[a.status as keyof typeof APPOINTMENT_STATUS]}</div>
                  </div>
                  <button className="btn sm" onClick={() => nav(`/kontakte/${a.contact_id}`)}>Gespräch vorbereiten</button>
                </div>
              ))}
              {openSteps.slice(0, 1).map((s: any) => (
                <div className="list-item" key={'o' + s.id}>
                  <div className="tl-icon"><GraduationCap size={15} aria-hidden /></div>
                  <div style={{ flex: 1 }}>
                    <div className="cell-title">{s.title}</div>
                    <div className="cell-sub">Lernplan · {ONBOARDING_AREAS[s.area as keyof typeof ONBOARDING_AREAS].label} · {ONBOARDING_KINDS[s.kind as keyof typeof ONBOARDING_KINDS]}{s.due_date && ` · fällig ${fmtDate(s.due_date)}`}</div>
                  </div>
                  <button className="btn sm" onClick={() => nav(s.lesson_id && s.course_id ? `/kurse/${s.course_id}?lektion=${s.lesson_id}` : '/onboarding')}>{s.lesson_id ? 'Lektion öffnen' : 'Zum Lernplan'}</button>
                </div>
              ))}
            </>
          )}
        </Card>

        <div className="grid grid-2">
          <Card title="Meine Termine" actions={<Link to="/termine" className="btn sm">Alle</Link>} flush>
            {!appts.data ? <Spinner /> : appts.data.rows.length === 0 ? <Empty title="Keine anstehenden Termine" /> : appts.data.rows.slice(0, 5).map((a: any) => (
              <div className="list-item" key={a.id}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="cell-title">{a.title} · <Link to={`/kontakte/${a.contact_id}`}>{a.contact_name}</Link></div>
                  <div className="cell-sub">{fmtWeekday(a.starts_at)}, {fmtTime(a.starts_at)} Uhr</div>
                </div>
                <Badge tone={a.status === 'bestaetigt' ? 'ok' : undefined}>{APPOINTMENT_STATUS[a.status as keyof typeof APPOINTMENT_STATUS]}</Badge>
              </div>
            ))}
            {laterTasks.length > 0 && <div className="card-head" style={{ borderTop: '1px solid var(--border)' }}><h3>Kommende Follow-ups</h3></div>}
            {laterTasks.map((t: any) => (
              <div className="list-item" key={t.id}>
                <div style={{ flex: 1 }}>
                  <div className="cell-title">{t.title}</div>
                  <div className="cell-sub">{t.contact_name ?? ''}</div>
                </div>
                <Badge>{relativeDays(t.due_date, today)}</Badge>
              </div>
            ))}
          </Card>

          {detail ? (
            <Card title="Mein Onboarding" actions={<Link to="/onboarding" className="btn sm primary">Lernplan öffnen</Link>}>
              <dl className="dl" style={{ marginBottom: 12 }}>
                <dt>Mentor</dt><dd>{detail.plan.mentor_name ?? '–'}</dd>
                <dt>Buddy</dt><dd>{detail.plan.buddy_name ?? '–'}</dd>
                <dt>Nächster Review</dt><dd>{detail.nextReview ? `${fmtDateTime(detail.nextReview.scheduled_at)} mit ${detail.nextReview.leader_name}` : <Badge tone="warn">noch nicht vereinbart</Badge>}</dd>
              </dl>
              <div className="small" style={{ marginBottom: 8 }}>
                Lerninhalte bearbeitet <strong>{detail.progress.lessons_done}/{detail.progress.lessons}</strong> · Praxis durchgeführt <strong>{detail.progress.practice_done}/{detail.progress.practice}</strong> · vom Mentor überprüft <strong>{detail.progress.verified}/{detail.progress.practice}</strong>
              </div>
              <div className="bar" aria-hidden><i style={{ width: `${Math.round((detail.progress.verified / Math.max(1, detail.progress.practice)) * 100)}%` }} /></div>
              <h3 style={{ margin: '12px 0 6px' }}>Nächste Schritte</h3>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {openSteps.slice(0, 3).map((s: any) => (
                  <li key={s.id} className="small" style={{ marginBottom: 4 }}>
                    {s.title} {s.due_date && <Badge tone={s.due_date < today ? 'danger' : undefined}>{fmtDate(s.due_date)}</Badge>}
                  </li>
                ))}
              </ul>
              {detail.lastReview?.next_steps && <p className="small muted" style={{ marginBottom: 0 }}>Vereinbart im letzten Review: {detail.lastReview.next_steps}</p>}
            </Card>
          ) : (
            <Card title="Meine Entwicklung"><Empty title="Kein Onboarding-Plan">Ihre Führungskraft kann Ihnen einen Lernplan zuordnen.</Empty></Card>
          )}
        </div>

        <Card title="Meine offenen Verkaufschancen" actions={<Link to="/pipeline" className="btn sm">Pipeline</Link>} flush>
          {!opps.data ? <Spinner /> : myOpps.length === 0 ? <Empty title="Keine offenen Verkaufschancen" /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Kontakt</th><th>Phase</th><th>Nächster Schritt</th></tr></thead>
                <tbody>
                  {myOpps.slice(0, 8).map((o: any) => (
                    <tr key={o.id} className="clickable" onClick={() => nav(`/kontakte/${o.contact_id}`)}>
                      <td className="cell-title">{o.contact_name}</td>
                      <td><Badge>{meta.stages.find((s) => s.id === o.stage_id)?.name}</Badge></td>
                      <td>{o.next_step ?? '–'} {o.next_step_due && <span className="muted small">bis {fmtDate(o.next_step_due)}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <section>
          <div className="kpi-group-title">Meine Ergebnisse <span>Laufender Monat · <Link to="/auswertung">mehr in der Auswertung</Link></span></div>
          {dash.data ? <FunnelRow values={values} onOpen={(k) => drill(k, meta.user.id, 'own')} /> : <Spinner />}
        </section>
      </div>
    </>
  );
}
