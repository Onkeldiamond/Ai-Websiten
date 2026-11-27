import path from 'node:path';
import { createApp } from './app.js';
import { readConfig } from './config.js';
import { getMeta, openDatabase } from './db/connection.js';

const cfg = readConfig();
const db = openDatabase(cfg.databasePath);
const mode = getMeta(db, 'mode');
const userCount = (db.prepare('SELECT COUNT(*) n FROM users').get() as { n: number }).n;

const app = createApp(
  { db, config: cfg, now: () => new Date() },
  { staticDir: process.env.NODE_ENV === 'production' ? path.resolve('dist') : undefined },
);

app.listen(cfg.port, () => {
  console.log(`\n  ${cfg.appName} – API läuft auf http://localhost:${cfg.port}`);
  console.log(`  Datenbank: ${cfg.databasePath} (Modus: ${mode ?? 'nicht initialisiert'})`);
  if (!userCount) {
    console.log('\n  Noch keine Zugänge vorhanden. Bitte zuerst ausführen:');
    console.log('    npm run demo:reset      (Demo mit fiktiven Daten)');
    console.log('    npm run setup:prod      (leere Echt-Datenbank mit Admin-Zugang)\n');
  }
});
