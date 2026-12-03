import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import {
  SESSION_COOKIE,
  authMiddleware,
  createSession,
  csrfGuard,
  destroySession,
  loginFailed,
  loginSucceeded,
  loginThrottle,
  requireAuth,
  verifyPassword,
} from './auth.js';
import type { AppContext } from './context.js';
import { getMeta } from './db/connection.js';
import { HttpError, errorHandler, h, parse } from './lib/http.js';
import { normalizeEmail } from './lib/normalize.js';
import { activitiesRouter, appointmentsRouter, tasksRouter } from './routes/activities.js';
import { adminRouter, metaRouter } from './routes/admin.js';
import { contactsRouter, duplicatesRouter } from './routes/contacts.js';
import { importRouter } from './routes/import.js';
import { metricsRouter } from './routes/metrics.js';
import { opportunitiesRouter } from './routes/opportunities.js';
import { demoRouter, intakeRouter } from './routes/intake.js';
import { accountRouter, adminAccountsRouter, inviteRouter } from './routes/accounts.js';
import { recruitingRouter, webinarsRouter } from './routes/webinars.js';
import { coursesRouter, onboardingRouter } from './routes/onboarding.js';
import { reviewsRouter, structureRouter } from './routes/structure.js';
import { loginSchema } from './validation.js';

export function createApp(ctx: AppContext, opts: { staticDir?: string } = {}) {
  const { db } = ctx;
  const app = express();
  app.disable('x-powered-by');
  // Hinter einem Hosting-Proxy (z. B. Render) TRUST_PROXY=1 setzen, damit Secure-Cookies und IP-Bremse korrekt arbeiten
  const tp = process.env.TRUST_PROXY;
  app.set('trust proxy', tp ? (Number.isNaN(Number(tp)) ? tp : Number(tp)) : 'loopback');
  app.use(helmet({ contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:'] } } }));
  app.use(express.json({ limit: '6mb' }));
  app.use(cookieParser());
  app.use(authMiddleware(db));

  const api = express.Router();
  api.use(csrfGuard);

  api.post(
    '/auth/login',
    h((req, res) => {
      const b = parse(loginSchema, req.body);
      const email = normalizeEmail(b.email)!;
      const key = `${req.ip}|${email}`;
      loginThrottle(key);
      const u = db.prepare('SELECT id, password_hash, active FROM users WHERE email = ?').get(email) as
        | { id: number; password_hash: string; active: number }
        | undefined;
      if (!u || !u.active || !verifyPassword(b.password, u.password_hash)) {
        loginFailed(key);
        throw new HttpError(401, 'E-Mail oder Passwort ist nicht korrekt.');
      }
      loginSucceeded(key);
      const s = createSession(db, u.id);
      res.cookie(SESSION_COOKIE, s.token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: ctx.config.cookieSecure,
        expires: s.expires,
        path: '/',
      });
      res.json({ ok: true });
    }),
  );
  api.post(
    '/auth/logout',
    h((req, res) => {
      const t = req.cookies?.[SESSION_COOKIE];
      if (t) destroySession(db, t);
      res.clearCookie(SESSION_COOKIE, { path: '/' });
      res.json({ ok: true });
    }),
  );
  /** Öffentlich: Name/Modus für die Anmeldeseite. Demo-Zugänge nur in einer Demo-Datenbank. */
  api.get(
    '/auth/config',
    h((_req, res) => {
      const mode = getMeta(db, 'mode') ?? 'unbekannt';
      const demoAccounts =
        mode === 'demo'
          ? (db.prepare('SELECT email, name, role FROM users WHERE active = 1 ORDER BY id').all() as { email: string; name: string; role: string }[])
          : [];
      res.json({ name: ctx.config.appName, tagline: ctx.config.appTagline, mode, demoAccounts, demoPassword: mode === 'demo' ? 'demo-passwort' : null });
    }),
  );
  api.get(
    '/auth/me',
    h((req, res) => {
      if (!req.user) throw new HttpError(401, 'Bitte anmelden.');
      res.json({ user: req.user });
    }),
  );

  api.get('/health', (_req, res) => res.json({ ok: true, mode: getMeta(db, 'mode') ?? 'unbekannt' }));
  api.use('/invite', inviteRouter(ctx)); // öffentlich: Passwort über Einladungslink setzen
  api.use('/demo', demoRouter(ctx)); // Demo-Ansichtswechsel (nur Demo-Datenbank)
  api.use(requireAuth);
  api.use('/meta', metaRouter(ctx));
  api.use('/contacts', contactsRouter(ctx));
  api.use('/contacts', recruitingRouter(ctx));
  api.use('/webinars', webinarsRouter(ctx));
  api.use('/duplicates', duplicatesRouter(ctx));
  api.use('/opportunities', opportunitiesRouter(ctx));
  api.use('/appointments', appointmentsRouter(ctx));
  api.use('/tasks', tasksRouter(ctx));
  api.use('/activities', activitiesRouter(ctx));
  api.use('/metrics', metricsRouter(ctx));
  api.use('/import', importRouter(ctx));
  api.use('/account', accountRouter(ctx));
  api.use('/admin', adminAccountsRouter(ctx));
  api.use('/admin', adminRouter(ctx));
  api.use('/structure', structureRouter(ctx));
  api.use('/reviews', reviewsRouter(ctx));
  api.use('/intake', intakeRouter(ctx));
  api.use('/onboarding', onboardingRouter(ctx));
  api.use('/courses', coursesRouter(ctx));
  api.use((_req, _res, next) => next(new HttpError(404, 'Unbekannter Endpunkt.')));

  app.use('/api', api);

  if (opts.staticDir && fs.existsSync(opts.staticDir)) {
    app.use(express.static(opts.staticDir, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => res.sendFile(path.join(opts.staticDir!, 'index.html')));
  }
  app.use(errorHandler);
  return app;
}
