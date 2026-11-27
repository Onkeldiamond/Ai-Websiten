import { BarChart3, CalendarClock, CheckSquare, Copy, FlaskConical, KanbanSquare, LayoutDashboard, LogOut, Settings, Upload, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { ROLES } from '../../../shared/enums';
import { useMetaCtx } from '../state';

function BrandMark() {
  return (
    <div className="brand-mark" aria-hidden>
      <svg width="20" height="20" viewBox="0 0 32 32">
        <path d="M6 23l7-8 5 4 8-10" stroke="#d9b867" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { meta, logout } = useMetaCtx();
  if (!meta) return null;
  const { user, app } = meta;
  const link = (to: string, icon: ReactNode, label: string, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')} title={label}>
      {icon}
      <span>{label}</span>
    </NavLink>
  );
  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Hauptnavigation">
        <div className="brand">
          <BrandMark />
          <div className="brand-text">
            <div className="brand-name">{app.name}</div>
            <div className="brand-tag">{app.tagline}</div>
          </div>
        </div>
        {link('/', <LayoutDashboard size={18} />, 'Übersicht', true)}
        {link('/kontakte', <Users size={18} />, 'Kontakte')}
        {link('/pipeline', <KanbanSquare size={18} />, 'Pipeline')}
        {link('/termine', <CalendarClock size={18} />, 'Termine')}
        {link('/aufgaben', <CheckSquare size={18} />, 'Aufgaben')}
        {link('/auswertung', <BarChart3 size={18} />, 'Auswertung')}
        <div className="nav-section">Daten</div>
        {link('/dubletten', <Copy size={18} />, 'Dubletten')}
        {link('/import', <Upload size={18} />, 'CSV-Import')}
        {user.role === 'admin' && link('/verwaltung', <Settings size={18} />, 'Verwaltung')}
        <div className="sidebar-foot">
          <div className="who">{user.name}</div>
          <div className="role">{ROLES[user.role]}</div>
          <button onClick={logout} title="Abmelden">
            <LogOut size={14} aria-hidden />
            <span>Abmelden</span>
          </button>
        </div>
      </nav>
      <div className="main">
        {app.mode === 'demo' && (
          <div className="demo-banner" role="note">
            <FlaskConical size={15} aria-hidden />
            <span>
              <strong>Demo-Umgebung:</strong> Alle Personen und Zahlen sind fiktiv. Keine echten Kundendaten eingeben.
            </span>
          </div>
        )}
        <main className="content" id="main">{children}</main>
      </div>
    </div>
  );
}
