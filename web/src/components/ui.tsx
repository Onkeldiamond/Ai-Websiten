import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../api';

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Card({ title, hint, actions, children, flush }: { title?: ReactNode; hint?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section className="card">
      {(title || actions) && (
        <div className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {hint && <div className="hint">{hint}</div>}
          </div>
          {actions}
        </div>
      )}
      <div className={'card-body' + (flush ? ' flush' : '')}>{children}</div>
    </section>
  );
}

type Tone = 'ok' | 'warn' | 'danger' | 'info' | 'gold' | undefined;
export const Badge = ({ tone, children }: { tone?: Tone; children: ReactNode }) => <span className={'badge ' + (tone ?? '')}>{children}</span>;

export function Spinner({ label = 'Wird geladen …' }: { label?: string }) {
  return (
    <div className="empty" role="status">
      <Loader2 size={20} className="spin" aria-hidden /> <span>{label}</span>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children}
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div className="alert error" role="alert">
      <AlertCircle size={16} aria-hidden />
      <span>{msg}</span>
    </div>
  );
}

export function Alert({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div className={'alert ' + tone} role={tone === 'error' ? 'alert' : 'status'}>
      {tone === 'info' ? <Info size={16} aria-hidden /> : <AlertCircle size={16} aria-hidden />}
      <div>{children}</div>
    </div>
  );
}

/* ---------- Formularfelder ---------- */
interface FieldProps {
  label: string;
  required?: boolean;
  error?: string;
  help?: ReactNode;
  className?: string;
  children: (id: string, describedBy?: string) => ReactNode;
}
export function Field({ label, required, error, help, className, children }: FieldProps) {
  const id = useId();
  const desc = error ? id + '-err' : help ? id + '-help' : undefined;
  return (
    <div className={'field ' + (error ? 'invalid ' : '') + (className ?? '')}>
      <label htmlFor={id}>
        {label}
        {required && <span className="req" aria-hidden>*</span>}
      </label>
      {children(id, desc)}
      {error ? (
        <span className="err" id={id + '-err'}>{error}</span>
      ) : (
        help && <span className="help" id={id + '-help'}>{help}</span>
      )}
    </div>
  );
}

export function TextField(p: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  required?: boolean;
  type?: string;
  help?: ReactNode;
  className?: string;
  placeholder?: string;
  autoFocus?: boolean;
  autoComplete?: string;
  inputMode?: 'decimal' | 'email' | 'tel' | 'text';
}) {
  return (
    <Field label={p.label} required={p.required} error={p.error} help={p.help} className={p.className}>
      {(id, d) => (
        <input
          id={id}
          className="input"
          type={p.type ?? 'text'}
          value={p.value}
          aria-describedby={d}
          aria-invalid={!!p.error}
          required={p.required}
          placeholder={p.placeholder}
          autoFocus={p.autoFocus}
          autoComplete={p.autoComplete}
          inputMode={p.inputMode}
          onChange={(e) => p.onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

export function SelectField(p: {
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  options: { value: string | number; label: string }[];
  error?: string;
  required?: boolean;
  help?: ReactNode;
  className?: string;
  placeholder?: string;
}) {
  return (
    <Field label={p.label} required={p.required} error={p.error} help={p.help} className={p.className}>
      {(id, d) => (
        <select id={id} className="select" value={p.value} aria-describedby={d} aria-invalid={!!p.error} onChange={(e) => p.onChange(e.target.value)}>
          {p.placeholder !== undefined && <option value="">{p.placeholder}</option>}
          {p.options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function TextArea(p: { label: string; value: string; onChange: (v: string) => void; error?: string; required?: boolean; className?: string; rows?: number; help?: ReactNode }) {
  return (
    <Field label={p.label} required={p.required} error={p.error} className={p.className} help={p.help}>
      {(id, d) => (
        <textarea id={id} className="textarea" rows={p.rows ?? 3} value={p.value} aria-describedby={d} aria-invalid={!!p.error} onChange={(e) => p.onChange(e.target.value)} />
      )}
    </Field>
  );
}

export const optionsFrom = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));

/* ---------- Dialog (natives <dialog>: Fokusfalle und Esc inklusive) ---------- */
export function Modal({ title, open, onClose, children, wide }: { title: string; open: boolean; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={'modal' + (wide ? ' wide' : '')} onClose={onClose} aria-labelledby="modal-title">
      {open && (
        <>
          <div className="modal-head">
            <h2 id="modal-title">{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Schließen">
              <X size={18} />
            </button>
          </div>
          <div className="modal-body">{children}</div>
        </>
      )}
    </dialog>
  );
}

/* ---------- Formular-Status ---------- */
export function useForm<T extends Record<string, any>>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = useCallback(<K extends keyof T>(k: K) => (v: T[K]) => setValues((s) => ({ ...s, [k]: v })), []);
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError) {
        setErrors(e.fields ?? {});
        setError(e.message);
      } else setError('Unerwarteter Fehler.');
      throw e;
    } finally {
      setBusy(false);
    }
  }, []);
  return { values, setValues, set, errors, error, setError, busy, run };
}

/* ---------- Toasts ---------- */
const ToastCtx = createContext<(msg: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string }[]>([]);
  const push = useCallback((msg: string) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-2), { id, msg }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-wrap" aria-live="polite">
        {items.map((t) => (
          <div className="toast" key={t.id}>
            <CheckCircle2 size={16} aria-hidden /> {t.msg}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- Daten laden ---------- */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    fn()
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && setError(e))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1), setData };
}
