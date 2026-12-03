import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { readConfig } from './config.js';
import { getMeta, openDatabase, setMeta, type DB } from './db/connection.js';
import { normalizeEmail } from './lib/normalize.js';
import { NO_PASSWORD, createInvite } from './routes/accounts.js';
import { ensureCourseTemplate } from './templates.js';

import { seedDemo } from '../scripts/seed-demo.js';

const cfg = readConfig();

/**
 * Öffentliche Demo-Instanz (DEMO_INSTANCE=true, eigene Datenbank, nur fiktive Daten):
 * Die Demo wird beim Start neu aufgebaut, wenn sie fehlt oder nicht von heute ist,
 * und der Prozess beendet sich nachts, damit Docker ihn mit frischen Daten neu startet.
 * Eine Datenbank, die nicht als Demo markiert ist, wird niemals angefasst.
 */
const demoInstance = process.env.DEMO_INSTANCE === 'true';
if (demoInstance && cfg.databasePath !== ':memory:' && fs.existsSync(cfg.databasePath)) {
  const probe = openDatabase(cfg.databasePath);
  const probeMode = getMeta(probe, 'mode');
  const seededOn = getMeta(probe, 'demo_seeded_on');
  probe.close();
  if (probeMode !== 'demo') {
    console.error(`Abbruch: ${cfg.databasePath} ist keine Demo-Datenbank. DEMO_INSTANCE nur mit eigener Demo-Datenbank verwenden.`);
    process.exit(1);
  }
  if (seededOn !== new Date().toISOString().slice(0, 10)) {
    for (const suffix of ['', '-wal', '-shm']) if (fs.existsSync(cfg.databasePath + suffix)) fs.unlinkSync(cfg.databasePath + suffix);
  }
}
const db = openDatabase(cfg.databasePath);
if (demoInstance && (db.prepare('SELECT COUNT(*) n FROM users').get() as { n: number }).n === 0) {
  db.transaction(() => {
    seedDemo(db);
    setMeta(db, 'demo_seeded_on', new Date().toISOString().slice(0, 10));
  })();
  console.log('  Demo mit fiktiven Daten aufgebaut.');
}
if (demoInstance) {
  // Kurz nach Mitternacht (UTC) beenden – Docker startet neu, die Demo wird frisch aufgebaut.
  const next = new Date();
  next.setUTCHours(24, 5, 0, 0);
  setTimeout(() => process.exit(0), next.getTime() - Date.now());
}

/**
 * Ersteinrichtung im Echtbetrieb (z. B. auf Render):
 * Ist die Datenbank leer und BOOTSTRAP_ADMIN_EMAIL gesetzt, wird ein Admin-Zugang angelegt
 * und ein Einladungslink ins Server-Log geschrieben. Es wird kein Passwort in der Konfiguration gespeichert.
 */
function bootstrap(db: DB) {
  const users = (db.prepare('SELECT COUNT(*) n FROM users').get() as { n: number }).n;
  const email = normalizeEmail(process.env.BOOTSTRAP_ADMIN_EMAIL);
  if (users === 0 && email) {
    setMeta(db, 'mode', 'production');
    const id = Number(
      db
        .prepare(`INSERT INTO users (email, name, role, career_level, password_hash, created_at) VALUES (?, ?, 'admin', 'direktor', ?, ?)`)
        .run(email, process.env.BOOTSTRAP_ADMIN_NAME ?? 'Administrator', NO_PASSWORD, new Date().toISOString()).lastInsertRowid,
    );
    // Optional vorab festgelegter Link-Schlüssel (BOOTSTRAP_INVITE_TOKEN), damit der erste Link
    // ohne Server-Zugriff bekannt ist. Gespeichert wird – wie immer – nur der Hash; einmal nutzbar, 14 Tage gültig.
    const preset = process.env.BOOTSTRAP_INVITE_TOKEN?.trim();
    const inv = createInvite(db, id, null, 'einladung', preset && /^[A-Za-z0-9_-]{24,}$/.test(preset) ? preset : undefined);
    const base = (process.env.PUBLIC_URL ?? `http://localhost:${cfg.port}`).replace(/\/$/, '');
    console.log('\n  ════════════════════════════════════════════════════════════');
    console.log(`  Ersteinrichtung: Admin-Zugang für ${email} angelegt.`);
    console.log('  Passwort festlegen über diesen Link (14 Tage gültig, nur einmal nutzbar):');
    console.log(`  ${base}/einladung/${inv.token}`);
    console.log('  ════════════════════════════════════════════════════════════\n');
    // Link zusätzlich in eine nur für den Server-Admin lesbare Datei neben der Datenbank schreiben
    if (cfg.databasePath !== ':memory:') {
      try {
        const file = path.join(path.dirname(path.resolve(cfg.databasePath)), 'ersteinrichtung-link.txt');
        fs.writeFileSync(file, `Admin-Zugang ${email}\n${base}/einladung/${inv.token}\n(gültig 14 Tage, einmal nutzbar)\n`, { mode: 0o600 });
      } catch {
        /* nur Komfort */
      }
    }
  }
  if (getMeta(db, 'mode') === 'production' && ensureCourseTemplate(db)) console.log('  Kursvorlage „Start als Vertriebspartner“ angelegt.');
}

/** Tägliche Sicherung der Datenbank (Standard: Ordner „backups“ neben der Datenbank, 14 Tage aufbewahrt). */
function scheduleBackups(db: DB) {
  if (cfg.databasePath === ':memory:' || process.env.BACKUPS === 'off') return;
  const dir = process.env.BACKUP_DIR ?? path.join(path.dirname(path.resolve(cfg.databasePath)), 'backups');
  const keep = Number(process.env.BACKUP_KEEP ?? 14);
  const run = async () => {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `crm-${new Date().toISOString().slice(0, 10)}.sqlite`);
      if (!fs.existsSync(file)) {
        await db.backup(file);
        console.log(`  Sicherung erstellt: ${file}`);
      }
      const files = fs.readdirSync(dir).filter((f) => /^crm-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f)).sort();
      for (const f of files.slice(0, Math.max(0, files.length - keep))) fs.unlinkSync(path.join(dir, f));
    } catch (e) {
      console.error('  Sicherung fehlgeschlagen:', e);
    }
  };
  setTimeout(run, 60_000);
  setInterval(run, 6 * 3600_000);
}

bootstrap(db);
const mode = getMeta(db, 'mode');
const userCount = (db.prepare('SELECT COUNT(*) n FROM users').get() as { n: number }).n;
if (mode === 'production') scheduleBackups(db);

const app = createApp(
  { db, config: cfg, now: () => new Date() },
  // Gebaute Oberfläche (npm run build) wird mit ausgeliefert, sofern vorhanden.
  { staticDir: path.resolve('dist') },
);

app.listen(cfg.port, () => {
  console.log(`\n  ${cfg.appName} – läuft auf Port ${cfg.port}`);
  console.log(`  Datenbank: ${cfg.databasePath} (Modus: ${mode ?? 'nicht initialisiert'})`);
  if (!userCount) {
    console.log('\n  Noch keine Zugänge vorhanden. Bitte zuerst ausführen:');
    console.log('    npm run demo:reset      (Demo mit fiktiven Daten)');
    console.log('    npm run setup:prod      (leere Echt-Datenbank mit Admin-Zugang)');
    console.log('  oder BOOTSTRAP_ADMIN_EMAIL setzen (Ersteinrichtung beim Hosting)\n');
  }
});
