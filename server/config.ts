import fs from 'node:fs';
import path from 'node:path';

/** Lädt eine lokale .env-Datei (ohne Zusatzpaket). Bereits gesetzte Variablen haben Vorrang. */
export function loadEnv(file = '.env') {
  const p = path.resolve(file);
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const val = m[2].replace(/^["']|["']$/g, '');
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}

export function readConfig() {
  loadEnv();
  return {
    port: Number(process.env.PORT ?? 3001),
    databasePath: process.env.DATABASE_PATH ?? 'data/demo.sqlite',
    appName: process.env.APP_NAME ?? 'Struktur Cockpit',
    appTagline: process.env.APP_TAGLINE ?? 'Vertrieb & Struktur',
    cookieSecure: process.env.COOKIE_SECURE === 'true',
  };
}
