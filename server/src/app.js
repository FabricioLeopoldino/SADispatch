import express from 'express';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import { errorHandler } from './http.js';
import { sessionMiddleware } from './auth/session.js';
import { authRoutes } from './routes/auth.js';
import { userRoutes } from './routes/users.js';
import { packingListRoutes } from './routes/packing-lists.js';
import { palletRoutes } from './routes/pallets.js';
import { checkRoutes } from './routes/check.js';
import { finalRoutes } from './routes/final.js';
import { historyRoutes } from './routes/history.js';
import { balanceRoutes } from './routes/balances.js';
import { exportRoutes } from './routes/export.js';
import { dispatchRoutes } from './routes/dispatch.js';
import { orderRoutes } from './routes/orders.js';
import { networkGuard } from './network.js';

function multerErrors(err, _req, res, next) {
  if (err?.name === 'MulterError') return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 422).json({ error: 'upload_error', code: err.code });
  return next(err);
}

export function createApp(deps = {}) {
  const app = express();
  const clock = deps.clock ?? { now: () => new Date() };
  const ctx = { ...deps, clock };
  app.disable('x-powered-by');
  // On Render a request passes visitor → Cloudflare → Render load balancer → this app, so the visitor's IP
  // is 3 hops back in X-Forwarded-For. Anything further left was written by the visitor and is not trusted.
  app.set('trust proxy', 3);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Never touches the database: an uptime monitor hits this every few minutes.
  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  const guard = networkGuard(deps.allowedIps ?? []);
  // Shows the IP the server sees, so the allow-list can be checked before it is switched on.
  app.get('/api/network', (req, res) => res.json({
    ip: String(req.ip ?? '').replace(/^::ffff:/, ''), restricted: (deps.allowedIps ?? []).length > 0, allowed: guard.isAllowed(req),
    headers: req.query.debug === '1' ? {
      forwardedFor: req.get('x-forwarded-for') ?? null, cfConnectingIp: req.get('cf-connecting-ip') ?? null,
      trueClientIp: req.get('true-client-ip') ?? null, realIp: req.get('x-real-ip') ?? null,
    } : undefined,
  }));
  app.use(guard.middleware);

  if (ctx.db) {
    app.use('/api', sessionMiddleware(ctx));
    app.use('/api/auth', authRoutes(ctx));
    app.use('/api/users', userRoutes(ctx));
    app.use('/api/packing-lists', packingListRoutes(ctx));
    app.use('/api/packing-lists', checkRoutes(ctx));
    app.use('/api/packing-lists', finalRoutes(ctx));
    app.use('/api/packing-lists', exportRoutes(ctx));
    app.use('/api/history', historyRoutes(ctx));
    app.use('/api/balances', balanceRoutes(ctx));
    app.use('/api/orders', orderRoutes(ctx));
    app.use('/api', palletRoutes(ctx));
    app.use('/api', dispatchRoutes(ctx));
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found' }));

  // The built iPad app: static files, and index.html for every app route.
  if (ctx.staticDir) {
    app.use(express.static(ctx.staticDir, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(path.resolve(ctx.staticDir), 'index.html')));
  }
  app.use(multerErrors);
  app.use(errorHandler);
  return app;
}
