/** Deutsche Formatierung: Datum, Uhrzeit, EUR, Prozent. Anzeige immer in Europe/Berlin. */
const TZ = 'Europe/Berlin';

export const fmtDate = (v?: string | null) => {
  if (!v) return '–';
  const d = v.length === 10 ? new Date(v + 'T12:00:00Z') : new Date(v);
  return d.toLocaleDateString('de-DE', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
};

export const fmtDateTime = (v?: string | null) => {
  if (!v) return '–';
  return new Date(v).toLocaleString('de-DE', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' Uhr';
};

export const fmtTime = (v: string) => new Date(v).toLocaleTimeString('de-DE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

export const fmtWeekday = (v: string) => new Date(v).toLocaleDateString('de-DE', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit' });

export const fmtEur = (cents?: number | null) =>
  cents === null || cents === undefined ? '–' : (cents / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

export const fmtPct = (v: number | null) => (v === null ? 'Keine Daten' : (v * 100).toLocaleString('de-DE', { maximumFractionDigits: 0 }) + ' %');

export const fmtNum = (n: number) => n.toLocaleString('de-DE');

/** Heute in Berlin als YYYY-MM-DD */
export const todayYmd = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

export const addDaysYmd = (ymd: string, n: number) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/** ISO → Wert für <input type="datetime-local"> (Browserzeit) */
export const toLocalInput = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const relativeDays = (ymd: string, today = todayYmd()) => {
  const diff = Math.round((Date.parse(ymd) - Date.parse(today)) / 86400000);
  if (diff === 0) return 'heute';
  if (diff === 1) return 'morgen';
  if (diff === -1) return 'gestern';
  return diff < 0 ? `vor ${-diff} Tagen` : `in ${diff} Tagen`;
};

export const fullName = (c: { first_name: string; last_name?: string | null }) => `${c.first_name} ${c.last_name ?? ''}`.trim();
