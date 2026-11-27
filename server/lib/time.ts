/**
 * Zeit-Hilfen. Fachliche Kalendertage gelten in Europe/Berlin,
 * gespeichert wird in UTC (ISO-8601).
 */
export const TZ = 'Europe/Berlin';

const dtf = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function offsetMinutes(at: Date): number {
  const p = Object.fromEntries(dtf.formatToParts(at).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

/** Beginn eines Berliner Kalendertags als UTC-ISO-String. */
export function dayStartUtc(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - offsetMinutes(new Date(guess)) * 60000;
  const off2 = offsetMinutes(new Date(t));
  t = guess - off2 * 60000;
  return new Date(t).toISOString();
}

/** Heutiges Datum in Berlin als YYYY-MM-DD. */
export function berlinDate(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function daysBetween(fromYmd: string, toYmd: string): number {
  return Math.round((Date.parse(toYmd + 'T00:00:00Z') - Date.parse(fromYmd + 'T00:00:00Z')) / 86400000);
}

export interface Period { from: string; to: string; fromUtc: string; toUtcExcl: string }

/** Zeitraum [from 00:00, to+1 00:00) in Berliner Zeit. */
export function makePeriod(from: string, to: string): Period {
  return { from, to, fromUtc: dayStartUtc(from), toUtcExcl: dayStartUtc(addDays(to, 1)) };
}

/** Gleich langer Zeitraum direkt davor (für den Vergleich mit der Vorperiode). */
export function previousPeriod(p: Period): Period {
  const len = daysBetween(p.from, p.to) + 1;
  return makePeriod(addDays(p.from, -len), addDays(p.from, -1));
}
