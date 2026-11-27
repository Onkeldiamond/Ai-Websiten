import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { PeriodFilter, periodQs, usePeriod } from '../components/PeriodFilter';
import { Alert, Badge, Card, Empty, ErrorBox, PageHeader, Spinner, useLoad } from '../components/ui';
import { fmtDate, fmtNum, fmtPct } from '../format';
import { useMeta } from '../state';
import { ROLES } from '../../../shared/enums';

export function ReportsPage() {
  const meta = useMeta();
  const nav = useNavigate();
  const [p, setP] = usePeriod();
  const q = periodQs({ ...p, owner_id: '' });
  const team = useLoad(() => api.get(`/metrics/team?${q}`), [q]);
  const defs = useLoad(() => api.get('/metrics/definitions'), []);

  const drill = (key: string, ownerId?: number) => nav(`/kennzahl/${key}?${periodQs({ ...p, owner_id: ownerId ? String(ownerId) : '' })}`);
  const N = ({ k, v, owner }: { k: string; v: number; owner?: number }) => (
    <button className="btn ghost sm num" style={{ minHeight: 0, padding: '2px 6px' }} onClick={() => drill(k, owner)} aria-label={`${v} – Datensätze anzeigen`}>{fmtNum(v)}</button>
  );
  const R = ({ r }: { r: { numerator: number; denominator: number; value: number | null } }) => (
    <span className="num">
      {r.value === null ? <span className="muted">Keine Daten</span> : fmtPct(r.value)}
      <div className="delta">{r.numerator} von {r.denominator}</div>
    </span>
  );

  return (
    <>
      <PageHeader
        title="Auswertung"
        subtitle={meta.user.role === 'partner' ? 'Ihre eigenen Ergebnisse.' : 'Ergebnisse je Person im Ihnen zugeordneten Bereich. Hinweise zeigen, wo Unterstützung sinnvoll sein kann.'}
      />
      <PeriodFilter value={p} onChange={setP} showOwner={false} />
      <ErrorBox error={team.error} />
      {!team.data ? <Spinner /> : (
        <Card
          title={`Team-Übersicht ${fmtDate(team.data.period.from)} – ${fmtDate(team.data.period.to)}`}
          hint="Zahlen anklicken, um die zugrunde liegenden Datensätze zu öffnen. Überfällig, ohne Follow-up und ohne Ergebnis beziehen sich auf den Stand heute."
          flush
        >
          {team.data.rows.length === 0 ? <Empty title="Keine Personen im Bereich" /> : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ minWidth: 240 }}>Person · Hinweise (Stand heute)</th>
                    <th className="r">Neue Interes&shy;senten</th>
                    <th className="r">Termine verein&shy;bart</th>
                    <th className="r">Wahr&shy;genommen</th>
                    <th>Wahrnehmungs&shy;quote</th>
                    <th className="r">Anträge</th>
                    <th className="r">Abschlüsse</th>
                    <th>Gewinn&shy;quote</th>
                    <th className="r">Aktivi&shy;täten</th>
                  </tr>
                </thead>
                <tbody>
                  {team.data.rows.map((row: any) => (
                    <tr key={row.user.id}>
                      <td>
                        <div className="cell-title">{row.user.name}</div>
                        <div className="cell-sub nowrap">{ROLES[row.user.role as keyof typeof ROLES]} · {row.user.team_name ?? 'kein Team'}</div>
                        {row.hints.length > 0 && (
                          <div className="hint-list" style={{ marginTop: 6 }}>{row.hints.map((h: string) => <Badge key={h} tone="warn">{h}</Badge>)}</div>
                        )}
                      </td>
                      <td className="r"><N k="contacts_new" v={row.values.contacts_new} owner={row.user.id} /></td>
                      <td className="r"><N k="appts_booked" v={row.values.appts_booked} owner={row.user.id} /></td>
                      <td className="r"><N k="appts_attended" v={row.values.appts_attended} owner={row.user.id} /></td>
                      <td><R r={row.rates.rate_attendance} /></td>
                      <td className="r"><N k="opps_application" v={row.values.opps_application} owner={row.user.id} /></td>
                      <td className="r"><N k="opps_won" v={row.values.opps_won} owner={row.user.id} /></td>
                      <td><R r={row.rates.rate_win} /></td>
                      <td className="r num">{fmtNum(row.activities)}</td>
                    </tr>
                  ))}
                  <tr style={{ background: 'var(--surface-2)' }}>
                    <td><strong>Gesamt (sichtbarer Bereich)</strong></td>
                    <td className="r"><N k="contacts_new" v={team.data.totals.values.contacts_new} /></td>
                    <td className="r"><N k="appts_booked" v={team.data.totals.values.appts_booked} /></td>
                    <td className="r"><N k="appts_attended" v={team.data.totals.values.appts_attended} /></td>
                    <td><R r={team.data.totals.rates.rate_attendance} /></td>
                    <td className="r"><N k="opps_application" v={team.data.totals.values.opps_application} /></td>
                    <td className="r"><N k="opps_won" v={team.data.totals.values.opps_won} /></td>
                    <td><R r={team.data.totals.rates.rate_win} /></td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <div id="definitionen" className="stack" style={{ marginTop: 24 }}>
        <Card title="Definitionen der Kennzahlen" hint="Alle Zahlen sind auf Ihren Berechtigungsbereich beschränkt. Als Testeintrag oder Dublette archivierte Kontakte zählen nicht.">
          {!defs.data ? <Spinner /> : (
            <div className="table-wrap">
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
          <strong>Bewusst noch nicht ausgewertet:</strong> Umsatz, Provision und Vertragsvolumen. Die betrieblichen Definitionen sind noch offen.
          Erfasst wird lediglich eine optionale monatliche Sparrate je Verkaufschance als Angabe. Sie wird nicht zu Umsatz summiert.
        </Alert>
      </div>
    </>
  );
}
