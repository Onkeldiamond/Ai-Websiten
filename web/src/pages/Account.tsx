import { Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, api } from '../api';
import { Alert, Card, ErrorBox, PageHeader, Spinner, TextField, useForm, useToast } from '../components/ui';
import { fmtDateTime } from '../format';
import { useMeta, useMetaCtx } from '../state';
import { ROLES } from '../../../shared/enums';

/** Öffentliche Seite: Passwort über Einladungslink setzen. */
export function InvitePage({ token }: { token: string }) {
  const { reload } = useMetaCtx();
  const [info, setInfo] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const f = useForm({ password: '', repeat: '' });
  useEffect(() => {
    api.get(`/invite/${token}`).then(setInfo).catch((e) => setErr(e instanceof ApiError ? e.message : 'Link ungültig.'));
  }, [token]);
  const submit = () =>
    f
      .run(async () => {
        if (f.values.password !== f.values.repeat) throw new ApiError(400, 'Die Passwörter stimmen nicht überein.', { repeat: 'Stimmt nicht überein.' });
        await api.post(`/invite/${token}`, { password: f.values.password });
        window.history.replaceState(null, '', '/');
        await reload();
      })
      .catch(() => {});
  return (
    <div className="login-page">
      <aside className="login-aside">
        <div />
        <div>
          <h1>Willkommen im <span className="gold">Struktur Cockpit.</span></h1>
          <p>Legen Sie Ihr persönliches Passwort fest. Danach sind Sie direkt angemeldet.</p>
        </div>
        <p className="small">Ihr Passwort kennt niemand außer Ihnen – auch nicht die Administration.</p>
      </aside>
      <main className="login-main">
        <div className="login-card">
          {err ? (
            <>
              <h2 style={{ fontSize: 22 }}>Link nicht mehr gültig</h2>
              <ErrorBox error={err} />
              <p className="muted">Bitte bei Ihrer Führungskraft oder der Administration einen neuen Link anfordern.</p>
              <a className="btn" href="/">Zur Anmeldung</a>
            </>
          ) : !info ? (
            <Spinner />
          ) : (
            <>
              <h2 style={{ fontSize: 22, marginBottom: 6 }}>{info.purpose === 'einladung' ? 'Zugang einrichten' : 'Neues Passwort festlegen'}</h2>
              <p className="muted" style={{ marginTop: 0 }}>{info.name} · {info.email}</p>
              <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
                <ErrorBox error={f.error} />
                <TextField label="Passwort" type="password" autoComplete="new-password" value={f.values.password} onChange={f.set('password')} error={f.errors.password} required autoFocus help="Mindestens 10 Zeichen. Ein Satz aus mehreren Wörtern ist gut zu merken." />
                <TextField label="Passwort wiederholen" type="password" autoComplete="new-password" value={f.values.repeat} onChange={f.set('repeat')} error={f.errors.repeat} required />
                <button className="btn primary" disabled={f.busy}>Passwort speichern und anmelden</button>
                <p className="small muted" style={{ margin: 0 }}>Der Link ist gültig bis {fmtDateTime(info.expires_at)} und nur einmal nutzbar.</p>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

/** Eigenes Konto: Passwort ändern. */
export function AccountPage() {
  const meta = useMeta();
  const toast = useToast();
  const f = useForm({ current: '', password: '', repeat: '' });
  const submit = () =>
    f
      .run(async () => {
        if (f.values.password !== f.values.repeat) throw new ApiError(400, 'Die neuen Passwörter stimmen nicht überein.', { repeat: 'Stimmt nicht überein.' });
        await api.post('/account/password', { current: f.values.current, password: f.values.password });
        f.setValues({ current: '', password: '', repeat: '' });
        toast('Passwort geändert – andere Geräte wurden abgemeldet');
      })
      .catch(() => {});
  return (
    <>
      <PageHeader title="Mein Konto" subtitle={`${meta.user.name} · ${meta.user.email} · ${ROLES[meta.user.role]}`} />
      <div style={{ maxWidth: 520 }}>
        <Card title="Passwort ändern">
          <form className="form" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
            <ErrorBox error={f.error} />
            <TextField label="Aktuelles Passwort" type="password" autoComplete="current-password" value={f.values.current} onChange={f.set('current')} error={f.errors.current} required />
            <TextField label="Neues Passwort" type="password" autoComplete="new-password" value={f.values.password} onChange={f.set('password')} error={f.errors.password} required help="Mindestens 10 Zeichen." />
            <TextField label="Neues Passwort wiederholen" type="password" autoComplete="new-password" value={f.values.repeat} onChange={f.set('repeat')} error={f.errors.repeat} required />
            <div className="form-actions"><button className="btn primary" disabled={f.busy}>Passwort ändern</button></div>
          </form>
        </Card>
      </div>
    </>
  );
}

/** Link anzeigen und kopieren (Einladungen werden persönlich weitergegeben, nicht vom System verschickt). */
export function InviteLinkBox({ name, link, expires }: { name: string; link: string; expires?: string | null }) {
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast('Link kopiert');
    } catch {
      toast('Bitte den Link markieren und kopieren');
    }
  };
  return (
    <div className="form">
      <Alert tone="info">
        Diesen Link persönlich an <strong>{name}</strong> weitergeben (z. B. per WhatsApp). Darüber wird das eigene Passwort festgelegt.
        {expires && <> Gültig bis {fmtDateTime(expires)}, nur einmal nutzbar.</>}
      </Alert>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input className="input" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Einladungslink" />
        <button className="btn" onClick={copy}><Copy size={15} /> Kopieren</button>
      </div>
    </div>
  );
}
