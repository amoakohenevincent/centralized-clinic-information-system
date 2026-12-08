import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import zlib from 'zlib';
import { env } from './config/env';
import { authRouter } from './routes/auth.routes';
import { patientsRouter } from './routes/patients.routes';
import { appointmentsRouter } from './routes/appointments.routes';
import { queueRouter } from './routes/queue.routes';
import { consultationsRouter } from './routes/consultations.routes';
import { prescriptionsRouter } from './routes/prescriptions.routes';
import { pharmacyRouter } from './routes/pharmacy.routes';
import { notificationsRouter } from './routes/notifications.routes';
import { adminRouter } from './routes/admin.routes';
import { syncRouter } from './routes/sync.routes';

function jsonGzipMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.path.startsWith('/api/sync/events')) {
    next();
    return;
  }
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!acceptEncoding.includes('gzip')) {
    next();
    return;
  }

  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (res.headersSent) {
      return originalJson(body);
    }
    const payload = JSON.stringify(body);
    if (payload.length < 1024) {
      return originalJson(body);
    }
    try {
      const compressed = zlib.gzipSync(Buffer.from(payload, 'utf8'), { level: 6 });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      return res.send(compressed);
    } catch {
      return originalJson(body);
    }
  }) as Response['json'];

  next();
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', 'strong');

  const allowedOrigins = new Set(
    [env.CLIENT_URL, env.APP_URL, 'http://localhost:3000', 'http://localhost:5173'].filter(Boolean)
  );

  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin requests and test clients without Origin header
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.has(origin) || origin.endsWith('.run.app')) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use('/api', jsonGzipMiddleware);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'CCIS API',
      database: 'sqlite',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/patients', patientsRouter);
  app.use('/api/appointments', appointmentsRouter);
  app.use('/api/queue', queueRouter);
  app.use('/api/consultations', consultationsRouter);
  app.use('/api/prescriptions', prescriptionsRouter);
  app.use('/api/pharmacy', pharmacyRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/sync', syncRouter);

  // Return JSON 404 for unknown API paths
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Safe centralized error handler (never leaks stack traces to clients)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    res.status(500).json({ error: 'An internal server error occurred. Please try again.' });
  });

  return app;
}
