import { Link } from 'react-router-dom';
import { ROLES } from '../../../shared/enums';
import { api } from '../api';
import { FUNNEL, FunnelRow, HintBadges, RateTile, useDrill, type RateView } from '../components/metrics';
import { PeriodFilter, periodQs, SCOPE_LABELS, usePeriod } from '../components/PeriodFilter';
import { Alert, Badge, Card, ErrorBox, PageHeader, Spinner, useLoad } from '../components/ui';
import { fmtDate, fmtNum } from '../format';
import { useMeta, userName } from '../state';

export function ReportsPage() {
  const meta = useMeta();
  const partner = meta.user.role === 'partner';
  const [p, setP] = usePeriod(partner ? 'own' : 'structure');
  const personId = p.person_id ? Number(p.person_id) : meta.user.id;
  const scope = partner ? 'own' : p.scope || 'structure';
  const q = periodQs({ from: p.from, to: p.to, person_id: String(personId), scope });
  const pq = periodQs({ from: p.from, to: p.to });
  const dash = useLoad(() => api.get(`/metrics/dashboard?${q}`), [q]);
  const tree = useLoad(() => (partner ? Promise.resolve({ nodes: [] }) : api.get(`/structure?${pq}`)), [pq, partner]);
  const defs = useLoad(() => api.get('/metrics/definitions'), []);
  const drill = useDrill(p);

  const values = Object.fromEntries((dash.data?.metrics ?? []).map((m: any) => [m.key, m.value]));
  const previous = Object.fromEntries((dash.data?.metrics ?? []).map((m: any) => [m.key, m.previous]));
  const nodes: any[] = tree.data?.nodes ?? [];
  const sum = (k: string) => nodes.reduce((s, n) => s + (n.own[k] ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Auswertung"
        subtitle={partner ? 'Ihre eigenen Ergebnisse und die vorgelagerten Aktivitäten.' : 'Ergebnisse und vorgelagerte Aktivitäten – für Sie, Ihr direktes Team oder Ihre gesamte Unterstruktur.'}
      />
      <PeriodFilter value={p} onChange={setP} />
      <ErrorBox error={dash.error} />
      <div className="stack">
        <section>
          <div className="kpi-group-title">
            Vertriebsaktivitäten <span>{personId === meta.user.id ? 'Ich' : userName(meta, personId)} · {SCOPE_LABELS[scope]} · {fmtDate(p.from)} – {fmtDate(p.to)}</span>
          </div>
          {dash.data ? <FunnelRow values={values} previous={previous} onOpen={(k) => drill(k, personId, scope)} /> : <Spinner />}
          <p className="small muted" style={{ margin: '6px 2px 0' }}>Jede Zahl wird nach ihrem eigenen Datum gefiltert (siehe Definitionen). Die Reihe zeigt Aktivitäten im Zeitraum, keine Kohorte derselben Personen.</p>
        </section>

        <section>
          <div className="kpi-group-title">Quoten <span>mit Zähler und Nenner · bei Nenner 0 „Keine Daten“</span></div>
          <div className="rates">{(dash.data?.rates ?? []).map((r: RateView) => <RateTile key={r.key} r={r} onOpen={(k) => drill(k, personId, scope)} />)}</div>
        </section>

        {!partner && (
          <Card title="Eigene Leistung je Person" hint={`Sichtbarer Bereich · ${fmtDate(p.from)} – ${fmtDate(p.to)} · Gesamt = Summe der Einzelwerte`} flush>
            {!tree.data ? <Spinner /> : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ minWidth: 220 }}>Person · Hinweise (heute)</th>
                      {FUNNEL.map((f) => <th key={f.key} className="r">{f.label.replace('Interessenten', 'Interes­senten')}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {nodes.map((n) => (
                      <tr key={n.id}>
                        <td>
                          <Link to={`/struktur/${n.id}`} className="cell-title">{n.name}</Link>
                          <div className="cell-sub nowrap">{ROLES[n.role as keyof typeof ROLES]} · {n.career_label ?? 'Stufe offen'}</div>
                          {n.hints.length > 0 && <div style={{ marginTop: 4 }}><HintBadges hints={n.hints} /></div>}
                        </td>
                        {FUNNEL.map((f) => (
                          <td key={f.key} className="r">
                            <button className="btn ghost sm num" style={{ minHeight: 0, padding: '2px 6px' }} onClick={() => drill(f.key, n.id, 'own')}>{fmtNum(n.own[f.key])}</button>
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr style={{ background: 'var(--surface-2)' }}>
                      <td><strong>Gesamt (sichtbarer Bereich)</strong></td>
                      {FUNNEL.map((f) => <td key={f.key} className="r num"><strong>{fmtNum(sum(f.key))}</strong></td>)}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}

        <Card title="Definitionen der Kennzahlen" hint="Alle Zahlen sind auf Ihren Berechtigungsbereich beschränkt. Als Testeintrag oder Dublette archivierte Kontakte zählen nicht.">
          {!defs.data ? <Spinner /> : (
            <div className="table-wrap" id="definitionen">
              <table className="table">
                <thead><tr><th>Kennzahl</th><th>Art</th><th>Gefiltert nach</th><th>Definition</th></tr></thead>
                <tbody>
                  {defs.data.metrics.map((m: any) => (
                    <tr key={m.key}>
                      <td className="cell-title">{m.label}</td>
                      <td>{m.kind === 'period' ? <Badge>Zeitraum</Badge> : <Badge tone="info">Stichtag</Badge>}</td>
                      <td>{m.basis}</td>
                      <td>{m.definition}</td>
                    </tr>
                  ))}
                  {defs.data.rates.map((r: any) => (
                    <tr key={r.key}>
                      <td className="cell-title">{r.label}</td>
                      <td><Badge tone="gold">Quote</Badge></td>
                      <td>wie Nenner</td>
                      <td>{r.definition} Bei Nenner 0: „Keine Daten“.</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Alert tone="warn">
          <strong>Bewusst noch nicht ausgewertet:</strong> Umsatz, Provision und Vertragsvolumen – die betrieblichen Definitionen sind offen.
          Erfasst wird nur eine optionale monatliche Sparrate je Verkaufschance als Angabe. Sie wird nicht summiert.
        </Alert>
      </div>
    </>
  );
}
