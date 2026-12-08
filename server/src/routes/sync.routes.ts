import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { clinicSyncBus, ClinicSyncEvent } from '../services/sync-bus.service';
import { UserRole } from '../middleware/auth.middleware';

export const syncRouter = Router();

interface SyncJwtPayload {
  sub: string;
  role: UserRole;
  email: string;
}

/**
 * Server-Sent Events (SSE) stream pushing live cross-role clinic updates
 * (appointments, triage check-ins, doctor summons, consultations, prescriptions,
 * pharmacy dispensing, and clinic messages) to connected dashboards in real time.
 */
syncRouter.get('/events', async (req: Request, res: Response) => {
  const headerToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : '';
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const token = headerToken || queryToken;

  if (!token) {
    res.status(401).json({ error: 'Authentication token required for live sync stream.' });
    return;
  }

  let decoded: SyncJwtPayload;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET) as SyncJwtPayload;
  } catch {
    res.status(401).json({ error: 'Invalid or expired live sync token.' });
    return;
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: decoded.sub },
    include: { patientProfile: { select: { id: true } } },
  });

  if (!dbUser || !dbUser.isActive) {
    res.status(401).json({ error: 'Account is inactive or no longer exists.' });
    return;
  }

  const userRole = dbUser.role as UserRole;
  const userPatientId = dbUser.patientProfile?.id ?? null;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(
    `event: connected\ndata: ${JSON.stringify({ role: userRole, timestamp: new Date().toISOString() })}\n\n`
  );

  const onEvent = (event: ClinicSyncEvent) => {
    // Patients only receive events scoped to their own patient record
    if (userRole === 'PATIENT') {
      if (!userPatientId || event.patientId !== userPatientId) {
        return;
      }
    }
    res.write(`event: sync\ndata: ${JSON.stringify(event)}\n\n`);
  };

  clinicSyncBus.on('clinic-sync', onEvent);

  const heartbeat = setInterval(() => {
    res.write(`: ping ${Date.now()}\n\n`);
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    clinicSyncBus.off('clinic-sync', onEvent);
  });
});
