import {
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckSquare,
  Copy,
  FlaskConical,
  GraduationCap,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Presentation,
  Settings,
  Upload,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ROLES } from '../../../shared/enums';
import { api } from '../api';
import { homeTitle, isLeader, useMetaCtx } from '../state';

function BrandMark() {
  return (
    <div className="brand-mark" aria-hidden>
      <svg width="20" height="20" viewBox="0 0 32 32">
        <path d="M6 23l7-8 5 4 8-10" stroke="#d9b867" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

const PERSONAS = [
  { key: 'tom', label: 'Tom', short: 'Tom' },
  { key: 'teamleiter', label: 'Teamleiter', short: 'Teamleiter' },
  { key: 'partner', label: 'Vertriebspartner', short: 'Partner' },
] as const;

/** Demo-Ansichtswechsel: echte Anmeldung als Beispielperson (nur Demo-Datenbank). */
function DemoSwitch() {
  const { meta, reload } = useMetaCtx();
  const nav = useNavigate();
  const [personas, setPersonas] = useState<{ key: string; id: number; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get('/demo/personas').then((r) => setPersonas(r.rows)).catch(() => setPersonas([]));
  }, []);
  if (!meta || meta.app.mode !== 'demo' || !personas.length) return null;
  const current = personas.find((p) => p.id === meta.user.id)?.key;
  const go = async (key: string) => {
    setBusy(true);
    try {
      await api.post('/demo/switch', { persona: key });
      await reload();
      nav('/');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="demo-switch" role="group" aria-label="Demo-Ansicht wechseln">
      <span className="demo-switch-label">
        <FlaskConical size={14} aria-hidden /> <span className="long">Ansicht (Demo):</span><span className="short">Demo</span>
      </span>
      <div className="segmented">
        {PERSONAS.map((p) => {
          const person = personas.find((x) => x.key === p.key);
          return (
            <button key={p.key} type="button" aria-pressed={current === p.key} disabled={busy} onClick={() => go(p.key)} title={person ? `Als ${person.name} ansehen` : undefined}>
              <span className="long">{p.label}</span>
              <span className="short">{p.short}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { meta, logout } = useMetaCtx();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  if (!meta) return null;
  const { user, app } = meta;
  const leader = isLeader(meta);
  const link = (to: string, icon: ReactNode, label: string, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')} title={label}>
      {icon}
      <span>{label}</span>
    </NavLink>
  );
  return (
    <div className={'shell' + (open ? ' nav-open' : '')}>
      <nav className="sidebar" aria-label="Hauptnavigation">
        <div className="brand">
          <BrandMark />
          <div className="brand-text">
            <div className="brand-name">{app.name}</div>
            <div className="brand-tag">{app.tagline}</div>
          </div>
          <button className="icon-btn nav-close" onClick={() => setOpen(false)} aria-label="Menü schließen">
            <X size={18} />
          </button>
        </div>
        {link('/', <LayoutDashboard size={18} />, homeTitle(meta), true)}
        {link('/eingang', <Inbox size={18} />, 'Eingang')}
        {link('/webinare', <Presentation size={18} />, 'Webinare')}
        {link('/kontakte', <Users size={18} />, 'Kontakte')}
        {link('/pipeline', <KanbanSquare size={18} />, 'Pipeline')}
        {link('/termine', <CalendarClock size={18} />, 'Termine')}
        {link('/aufgaben', <CheckSquare size={18} />, 'Aufgaben')}
        <div className="nav-section">Team & Entwicklung</div>
        {user.role !== 'partner' && link('/struktur', <Network size={18} />, 'Struktur')}
        {(meta.hasPlan || leader) && link('/onboarding', <GraduationCap size={18} />, meta.hasPlan && !leader ? 'Mein Onboarding' : 'Onboarding')}
        {link('/kurse', <BookOpen size={18} />, 'Kurse')}
        {link('/auswertung', <BarChart3 size={18} />, 'Auswertung')}
        <div className="nav-section">Daten</div>
        {link('/dubletten', <Copy size={18} />, 'Dubletten')}
        {link('/import', <Upload size={18} />, 'CSV-Import')}
        {user.role === 'admin' && link('/verwaltung', <Settings size={18} />, 'Verwaltung')}
        {link('/konto', <UserCog size={18} />, 'Mein Konto')}
        <div className="sidebar-foot">
          <NavLink to="/konto" className="who" style={{ color: '#fff', textDecoration: 'none' }} title="Mein Konto">{user.name}</NavLink>
          <div className="role">{ROLES[user.role]}</div>
          <button onClick={logout} title="Abmelden">
            <LogOut size={14} aria-hidden />
            <span>Abmelden</span>
          </button>
        </div>
      </nav>
      <div className="nav-backdrop" onClick={() => setOpen(false)} aria-hidden />
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Menü öffnen">
            <Menu size={20} />
          </button>
          <div className="topbar-who">
            <strong>{user.name}</strong> <span className="muted">· {ROLES[user.role]}</span>
          </div>
          <DemoSwitch />
        </header>
        {app.mode === 'demo' && (
          <div className="demo-banner" role="note">
            <FlaskConical size={15} aria-hidden />
            <span>
              <strong>Beispieldaten:</strong> Alle Personen, Kontakte und Zahlen sind fiktiv.<span className="long"> Der Ansichtswechsel meldet Sie als Beispielperson an – die Zugriffsrechte gelten unverändert.</span>
            </span>
          </div>
        )}
        <main className="content" id="main">{children}</main>
      </div>
    </div>
  );
}
