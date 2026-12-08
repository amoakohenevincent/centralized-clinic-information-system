import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, authorizeRoles, AuthRequest } from '../middleware/auth.middleware';
import { smsService } from '../services/sms/sms.service';
import { env } from '../config/env';
import { clinicSyncBus } from '../services/sync-bus.service';
import { normalizeGhanaianPhoneNumber } from '../services/sms/phone-number.util';

export const notificationsRouter = Router();

notificationsRouter.use(authenticate);

const sendSmsSchema = z.object({
  patientId: z.string().optional(),
  phoneNumber: z.string().trim().min(5, 'Phone number is required.'),
  messageType: z
    .enum([
      'APPOINTMENT_BOOKED',
      'APPOINTMENT_CONFIRMED',
      'PATIENT_CHECKED_IN',
      'PRESCRIPTION_READY',
      'MANUAL_NOTICE',
    ])
    .default('MANUAL_NOTICE'),
  messageContent: z
    .string()
    .trim()
    .min(5, 'Message content must be at least 5 characters.')
    .max(320, 'SMS message content should not exceed 320 characters.'),
  deduplicationKey: z.string().trim().optional(),
});

notificationsRouter.post(
  '/sms',
  authorizeRoles('RECEPTIONIST', 'DOCTOR', 'PHARMACIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const parsed = sendSmsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid SMS request.' });
      return;
    }

    // Automatically link patientId by phone number when staff sends a notice manually
    let resolvedPatientId = parsed.data.patientId;
    if (!resolvedPatientId) {
      const normalized = normalizeGhanaianPhoneNumber(parsed.data.phoneNumber);
      const matchedPatient = await prisma.patient.findFirst({
        where: {
          OR: [
            { phone: parsed.data.phoneNumber },
            ...(normalized.valid && normalized.normalized
              ? [{ normalizedPhone: normalized.normalized }]
              : []),
          ],
        },
        select: { id: true },
      });
      if (matchedPatient) {
        resolvedPatientId = matchedPatient.id;
      }
    }

    const result = await smsService.dispatch({
      patientId: resolvedPatientId,
      phoneNumber: parsed.data.phoneNumber,
      messageType: parsed.data.messageType,
      messageContent: parsed.data.messageContent,
      deduplicationKey: parsed.data.deduplicationKey,
    });

    clinicSyncBus.publish({
      topic: 'MESSAGE_SENT',
      summary: `${req.user!.fullName} sent a clinic message to ${result.log.phoneNumber}.`,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      patientId: resolvedPatientId,
    });

    res.status(result.duplicatePrevented ? 200 : 201).json({
      duplicatePrevented: result.duplicatePrevented,
      smsLog: result.log,
    });
  }
);

notificationsRouter.get('/sms', async (req: AuthRequest, res: Response) => {
  const where: Record<string, unknown> = {};
  if (req.user!.role === 'PATIENT') {
    if (!req.user!.patientId) {
      res.json({ providerMode: env.SMS_PROVIDER, smsLogs: [] });
      return;
    }
    where.patientId = req.user!.patientId;
  } else if (req.query.patientId) {
    where.patientId = String(req.query.patientId);
  }

  const smsLogs = await prisma.sMSLog.findMany({
    where,
    include: {
      patient: {
        select: { id: true, patientNumber: true, legalName: true },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  res.json({
    providerMode: (process.env.SMS_PROVIDER || env.SMS_PROVIDER).toUpperCase(),
    twilioConfigured: Boolean(
      (process.env.TWILIO_ACCOUNT_SID || env.TWILIO_ACCOUNT_SID) &&
        (process.env.TWILIO_AUTH_TOKEN || env.TWILIO_AUTH_TOKEN) &&
        (process.env.TWILIO_PHONE_NUMBER || env.TWILIO_PHONE_NUMBER)
    ),
    smsLogs,
  });
});

notificationsRouter.get('/sms/:id', async (req: AuthRequest, res: Response) => {
  const smsLog = await prisma.sMSLog.findUnique({
    where: { id: req.params.id },
    include: { patient: { select: { id: true, patientNumber: true, legalName: true } } },
  });

  if (!smsLog) {
    res.status(404).json({ error: 'SMS notification record not found.' });
    return;
  }

  if (req.user!.role === 'PATIENT' && smsLog.patientId !== req.user!.patientId) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  res.json({ smsLog });
});
