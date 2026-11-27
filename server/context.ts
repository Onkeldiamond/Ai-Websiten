import type { DB } from './db/connection.js';

export interface AppConfig {
  appName: string;
  appTagline: string;
  cookieSecure: boolean;
}

export interface AppContext {
  db: DB;
  config: AppConfig;
  /** Uhr – in Tests austauschbar, damit Kennzahlen reproduzierbar sind. */
  now: () => Date;
}
