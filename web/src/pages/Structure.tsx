import { ChevronDown, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { HintBadges } from '../components/metrics';
import { PeriodFilter, periodQs, usePeriod } from '../components/PeriodFilter';
import { Alert, Card, ErrorBox, PageHeader, Spinner, useLoad } from '../components/ui';
import { fmtDate, fmtNum } from '../format';

interface Node {
  id: number;
  name: string;
  role: string;
  career_label: string | null;
  parent_id: number | null;
  team_name: string | null;
  direct_count: number;
  structure_count: number;
  total: Record<string, number>;
  own: Record<string, number>;
  hints: { text: string; tone: string }[];
  onboarding: any;
}

export function StructurePage() {
  const nav = useNavigate();
  const [p, setP] = usePeriod();
  const q = periodQs({ from: p.from, to: p.to });
  const { data, error } = useLoad(() => api.get(`/structure?${q}`), [q]);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const nodes: Node[] = data?.nodes ?? [];
  const children = useMemo(() => {
    const m = new Map<number | null, Node[]>();
    for (const n of nodes) m.set(n.parent_id, [...(m.get(n.parent_id) ?? []), n]);
    for (const list of m.values()) list.sort((a, b) => b.direct_count - a.direct_count || a.name.localeCompare(b.name));
    return m;
  }, [nodes]);
  const toggle = (id: number) => setCollapsed((s) => {
    const n = new Set(s);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });

  const renderNode = (n: Node) => {
    const kids = children.get(n.id) ?? [];
    const isOpen = !collapsed.has(n.id);
    return (
      <li key={n.id}>
        <div className="tree-row" onClick={() => nav(`/struktur/${n.id}`)} role="link" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && nav(`/struktur/${n.id}`)} aria-label={`${n.name} öffnen`}>
          <button className="toggle" disabled={!kids.length} onClick={(e) => (e.stopPropagation(), toggle(n.id))} aria-label={isOpen ? `Unterstruktur von ${n.name} einklappen` : `Unterstruktur von ${n.name} ausklappen`} aria-expanded={kids.length ? isOpen : undefined}>
            {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
          <div style={{ minWidth: 0 }}>
            <span className="person-name">{n.name}</span>
            {n.direct_count > 0 && <span className="leader-pill">führt {n.direct_count}{n.structure_count > n.direct_count ? ` · ${n.structure_count} gesamt` : ''}</span>}
            {n.onboarding && <span className="leader-pill" style={{ color: 'var(--brand-gold-700)', background: 'var(--brand-gold-50)' }}>in Einarbeitung</span>}
            <div className="person-meta">{n.career_label ?? 'Stufe offen'}{n.team_name ? ` · ${n.team_name}` : ''}</div>
          </div>
          <div className="n" title="Neue Interessenten (gesamte Unterstruktur)">{fmtNum(n.total.contacts_new)}</div>
          <div className="n" title="Gespräche dokumentiert (gesamte Unterstruktur)">{fmtNum(n.total.conversations)}</div>
          <div className="n" title="Anträge eingereicht (gesamte Unterstruktur)">{fmtNum(n.total.opps_application)}</div>
          <div className="n" title="Abschlüsse bestätigt (gesamte Unterstruktur)">{fmtNum(n.total.opps_won)}</div>
          <div className="hints-cell"><HintBadges hints={n.hints.slice(0, 2)} />{n.hints.length > 2 && <span className="small muted"> +{n.hints.length - 2}</span>}</div>
        </div>
        {kids.length > 0 && isOpen && <ul>{kids.map(renderNode)}</ul>}
      </li>
    );
  };

  return (
    <>
      <PageHeader title="Vertriebsstruktur" subtitle="Zuständige Führungsperson und Karrierestufe sind getrennte Eigenschaften. Person anklicken für Details." />
      <PeriodFilter value={p} onChange={setP} showScope={false} />
      <ErrorBox error={error} />
      <Card
        title="Strukturbaum"
        hint={data ? `${nodes.length} Personen sichtbar · Kennzahlen ${fmtDate(data.period.from)} – ${fmtDate(data.period.to)} für die jeweilige Person inkl. Unterstruktur` : undefined}
        flush
      >
        {!data ? <Spinner /> : (
          <>
            <div className="tree-row tree-head" aria-hidden>
              <span />
              <span>Person · Stufe · Team</span>
              <span className="n">Neue Inter.</span>
              <span className="n">Gespräche</span>
              <span className="n">Anträge</span>
              <span className="n">Abschlüsse</span>
              <span>Hinweise (heute)</span>
            </div>
            <ul className="tree">{(children.get(null) ?? []).map(renderNode)}</ul>
          </>
        )}
      </Card>
      <div style={{ marginTop: 16 }}>
        <Alert tone="info">
          Ergebnisse werden der <strong>aktuell</strong> verantwortlichen Person und ihrer <strong>aktuellen</strong> Struktur zugerechnet. Strukturwechsel werden protokolliert, eine historische Zuordnung (wer war zum Zeitpunkt des Abschlusses in welchem Team) ist noch nicht umgesetzt.
        </Alert>
      </div>
    </>
  );
}
