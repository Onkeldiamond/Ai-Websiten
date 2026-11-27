import { useEffect, useState } from 'react';
import { ROLES } from '../../../shared/enums';
import { api } from '../api';
import { ErrorBox, TextField, useForm } from '../components/ui';
import { useMetaCtx } from '../state';

interface AuthConfig { name: string; tagline: string; mode: string; demoAccounts: { email: string; name: string; role: keyof typeof ROLES }[]; demoPassword: string | null }

export function LoginPage() {
  const { reload } = useMetaCtx();
  const [cfg, setCfg] = useState<AuthConfig | null>(null);
  const f = useForm({ email: '', password: '' });
  useEffect(() => {
    api.get<AuthConfig>('/auth/config').then(setCfg).catch(() => {});
  }, []);
  const submit = (email = f.values.email, password = f.values.password) =>
    f.run(async () => {
      await api.post('/auth/login', { email, password });
      await reload();
    }).catch(() => {});

  const persona = (key: string) =>
    f.run(async () => {
      await api.post('/demo/switch', { persona: key });
      await reload();
    }).catch(() => {});

  return (
    <div className="login-page">
      <aside className="login-aside">
        <div className="row" style={{ gap: 12 }}>
          <div className="brand-mark" aria-hidden>
            <svg width="20" height="20" viewBox="0 0 32 32"><path d="M6 23l7-8 5 4 8-10" stroke="#d9b867" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
          <div>
            <div className="brand-name">{cfg?.name ?? 'Struktur Cockpit'}</div>
            <div className="brand-tag">{cfg?.tagline}</div>
          </div>
        </div>
        <div>
          <h1>Interessenten, Gespräche und Team-Entwicklung <span className="gold">an einem Ort.</span></h1>
          <p>Verlässliche Nachverfolgung, nachvollziehbare Ergebnisse und ein klarer Blick darauf, wo Unterstützung gebraucht wird.</p>
        </div>
        <p className="small">Erste Version für den Pilotbetrieb.</p>
      </aside>
      <main className="login-main">
        <div className="login-card">
          <h2 style={{ fontSize: 22, marginBottom: 6 }}>Anmelden</h2>
          <p className="muted" style={{ marginTop: 0 }}>Mit Ihrem persönlichen Zugang.</p>
          <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
            <ErrorBox error={f.error} />
            <TextField label="E-Mail" type="email" autoComplete="username" value={f.values.email} onChange={f.set('email')} required autoFocus />
            <TextField label="Passwort" type="password" autoComplete="current-password" value={f.values.password} onChange={f.set('password')} required />
            <button className="btn primary" disabled={f.busy} style={{ marginTop: 4 }}>Anmelden</button>
          </form>
          {cfg?.mode === 'demo' && cfg.demoAccounts.length > 0 && (
            <div className="demo-users">
              <strong>Demo: Ansicht wählen</strong> <span className="muted">(fiktive Beispielpersonen)</span>
              {[
                ['tom', 'Tom', 'Gesamtstruktur'],
                ['teamleiter', 'Teamleiter (Markus Feld)', 'Mein Team'],
                ['partner', 'Vertriebspartnerin (Nora Fink)', 'Mein Tag'],
              ].map(([key, label, view]) => (
                <button key={key} type="button" onClick={() => persona(key)}>
                  <span><strong>{label}</strong></span>
                  <span className="muted">{view}</span>
                </button>
              ))}
              <details style={{ marginTop: 12 }}>
                <summary className="small">Alle Demo-Zugänge (Passwort: <code>{cfg.demoPassword}</code>)</summary>
                {cfg.demoAccounts.map((a) => (
                  <button key={a.email} type="button" onClick={() => submit(a.email, cfg.demoPassword!)}>
                    <span>{a.name}</span>
                    <span className="muted">{ROLES[a.role]}</span>
                  </button>
                ))}
              </details>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
