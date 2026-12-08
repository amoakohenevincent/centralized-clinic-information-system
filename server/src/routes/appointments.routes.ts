import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, authorizeRoles, AuthRequest } from '../middleware/auth.middleware';
import { generateAppointmentNumber } from '../utils/identifiers';
import { smsService } from '../services/sms/sms.service';
import { recordAuditLog } from '../services/audit.service';
import { clinicSyncBus } from '../services/sync-bus.service';

export const appointmentsRouter = Router();

appointmentsRouter.use(authenticate);

export const CLINIC_SLOTS = [
  { startTime: '08:30', endTime: '09:00' },
  { startTime: '09:00', endTime: '09:30' },
  { startTime: '09:30', endTime: '10:00' },
  { startTime: '10:00', endTime: '10:30' },
  { startTime: '10:30', endTime: '11:00' },
  { startTime: '11:00', endTime: '11:30' },
  { startTime: '11:30', endTime: '12:00' },
  { startTime: '13:30', endTime: '14:00' },
  { startTime: '14:00', endTime: '14:30' },
  { startTime: '14:30', endTime: '15:00' },
  { startTime: '15:00', endTime: '15:30' },
  { startTime: '15:30', endTime: '16:00' },
];

const createAppointmentSchema = z.object({
  patientId: z.string().min(1).optional(),
  doctorId: z.string().min(1, 'Please select a clinician.'),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD.'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Start time must be HH:mm.'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'End time must be HH:mm.'),
  appointmentType: z.enum(['SCHEDULED', 'WALK_IN', 'FOLLOW_UP']).default('SCHEDULED'),
  reason: z.string().trim().min(4, 'Please state the reason for the clinic visit.'),
  autoCheckIn: z.boolean().optional(),
});

appointmentsRouter.get('/slots', async (req: AuthRequest, res: Response) => {
  const doctorId = String(req.query.doctorId || '').trim();
  const date = String(req.query.date || '').trim();

  if (!doctorId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Valid doctorId and date (YYYY-MM-DD) are required.' });
    return;
  }

  const booked = await prisma.appointment.findMany({
    where: {
      doctorId,
      appointmentDate: date,
      status: { not: 'CANCELLED' },
    },
    select: { startTime: true, endTime: true },
  });

  const bookedStarts = new Set(booked.map((b) => b.startTime));

  const slots = CLINIC_SLOTS.map((slot) => ({
    ...slot,
    available: !bookedStarts.has(slot.startTime),
  }));

  res.json({ date, doctorId, slots });
});

appointmentsRouter.post(
  '/',
  authorizeRoles('PATIENT', 'RECEPTIONIST', 'DOCTOR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const parsed = createAppointmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid appointment data.' });
      return;
    }

    const data = parsed.data;
    if (data.startTime >= data.endTime) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }

    const targetPatientId = req.user!.role === 'PATIENT' ? req.user!.patientId : data.patientId;
    if (!targetPatientId) {
      res.status(400).json({ error: 'Valid patientId is required.' });
      return;
    }

    const [patient, doctor] = await Promise.all([
      prisma.patient.findUnique({ where: { id: targetPatientId } }),
      prisma.user.findFirst({ where: { id: data.doctorId, role: 'DOCTOR', isActive: true } }),
    ]);

    if (!patient) {
      res.status(404).json({ error: 'Patient record not found.' });
      return;
    }
    if (!doctor) {
      res.status(404).json({ error: 'Selected clinician was not found or is inactive.' });
      return;
    }

    // Backend overlap validation for doctor schedule & patient double-booking
    const overlappingDoctor = await prisma.appointment.findFirst({
      where: {
        doctorId: doctor.id,
        appointmentDate: data.appointmentDate,
        status: { not: 'CANCELLED' },
        AND: [{ startTime: { lt: data.endTime } }, { endTime: { gt: data.startTime } }],
      },
    });

    if (overlappingDoctor) {
      res.status(409).json({
        error: `${doctor.fullName} already has an appointment between ${overlappingDoctor.startTime} and ${overlappingDoctor.endTime} on ${data.appointmentDate}.`,
      });
      return;
    }

    const overlappingPatient = await prisma.appointment.findFirst({
      where: {
        patientId: patient.id,
        appointmentDate: data.appointmentDate,
        status: { not: 'CANCELLED' },
        AND: [{ startTime: { lt: data.endTime } }, { endTime: { gt: data.startTime } }],
      },
    });

    if (overlappingPatient) {
      res.status(409).json({
        error: `Patient already has a booked appointment overlapping ${data.startTime}–${data.endTime} on ${data.appointmentDate}.`,
      });
      return;
    }

    const shouldAutoCheckIn =
      Boolean(data.autoCheckIn) && ['RECEPTIONIST', 'ADMIN'].includes(req.user!.role);

    const appointment = await prisma.$transaction(async (tx) => {
      const appointmentNumber = await generateAppointmentNumber(tx as unknown as typeof prisma);
      let queuePosition: number | null = null;
      if (shouldAutoCheckIn) {
        const lastQueue = await tx.appointment.aggregate({
          where: {
            appointmentDate: data.appointmentDate,
            queuePosition: { not: null },
          },
          _max: { queuePosition: true },
        });
        queuePosition = (lastQueue._max.queuePosition ?? 0) + 1;
      }

      return tx.appointment.create({
        data: {
          appointmentNumber,
          patientId: patient.id,
          doctorId: doctor.id,
          appointmentDate: data.appointmentDate,
          startTime: data.startTime,
          endTime: data.endTime,
          appointmentType: data.appointmentType,
          reason: data.reason,
          status: shouldAutoCheckIn ? 'CHECKED_IN' : 'BOOKED',
          checkedInAt: shouldAutoCheckIn ? new Date() : null,
          queuePosition,
        },
        include: {
          patient: true,
          doctor: { select: { id: true, fullName: true, specialization: true } },
        },
      });
    });

    await recordAuditLog({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: shouldAutoCheckIn ? 'APPOINTMENT_WALKIN_CHECKED_IN' : 'APPOINTMENT_BOOKED',
      entityType: 'Appointment',
      entityId: appointment.id,
      updatedValues: {
        appointmentNumber: appointment.appointmentNumber,
        date: appointment.appointmentDate,
        time: appointment.startTime,
      },
      ipAddress: req.ip,
    });

    // Trigger SMS confirmation (non-blocking if provider unavailable)
    const smsResult = shouldAutoCheckIn
      ? await smsService.sendPatientCheckedIn({
          patientId: patient.id,
          appointmentId: appointment.id,
          appointmentNumber: appointment.appointmentNumber,
          phoneNumber: patient.normalizedPhone,
          doctorName: doctor.fullName,
          queuePosition: appointment.queuePosition ?? 1,
        })
      : await smsService.sendAppointmentBooked({
          patientId: patient.id,
          appointmentId: appointment.id,
          appointmentNumber: appointment.appointmentNumber,
          phoneNumber: patient.normalizedPhone,
          doctorName: doctor.fullName,
          appointmentDate: appointment.appointmentDate,
          startTime: appointment.startTime,
        });

    clinicSyncBus.publish({
      topic: shouldAutoCheckIn ? 'APPOINTMENT_CHECKED_IN' : 'APPOINTMENT_BOOKED',
      summary: shouldAutoCheckIn
        ? `${patient.legalName} checked in as Queue #${appointment.queuePosition ?? 1} for ${doctor.fullName}.`
        : `${patient.legalName} booked ${appointment.appointmentNumber} with ${doctor.fullName} (${appointment.appointmentDate} ${appointment.startTime}).`,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      patientId: patient.id,
      doctorId: doctor.id,
      appointmentId: appointment.id,
    });

    res.status(201).json({ appointment, smsNotification: smsResult.log });
  }
);

appointmentsRouter.get('/', async (req: AuthRequest, res: Response) => {
  const user = req.user!;
  const date = req.query.date ? String(req.query.date) : undefined;
  const status = req.query.status ? String(req.query.status) : undefined;
  const search = req.query.search ? String(req.query.search).trim() : undefined;

  const where: Record<string, unknown> = {};
  if (user.role === 'PATIENT') {
    if (!user.patientId) {
      res.json({ appointments: [] });
      return;
    }
    where.patientId = user.patientId;
  } else if (user.role === 'DOCTOR' && req.query.mine === 'true') {
    where.doctorId = user.id;
  }

  if (date) where.appointmentDate = date;
  if (status && status !== 'ALL') where.status = status;
  if (search) {
    where.OR = [
      { appointmentNumber: { contains: search.toUpperCase() } },
      { patient: { legalName: { contains: search } } },
      { patient: { patientNumber: { contains: search.toUpperCase() } } },
      { patient: { campusId: { contains: search.toUpperCase() } } },
    ];
  }

  const appointments = await prisma.appointment.findMany({
    where,
    include: {
      patient: {
        select: {
          id: true,
          patientNumber: true,
          legalName: true,
          preferredName: true,
          campusId: true,
          category: true,
          normalizedPhone: true,
        },
      },
      doctor: {
        select: { id: true, fullName: true, specialization: true },
      },
      consultation: {
        select: { id: true, status: true },
      },
    },
    orderBy: [{ appointmentDate: 'desc' }, { startTime: 'asc' }],
    take: 150,
  });

  res.json({ appointments });
});

appointmentsRouter.get('/:id', async (req: AuthRequest, res: Response) => {
  const appointment = await prisma.appointment.findUnique({
    where: { id: req.params.id },
    include: {
      patient: true,
      doctor: { select: { id: true, fullName: true, specialization: true } },
      consultation: {
        include: { vitalSigns: true, diagnoses: true },
      },
    },
  });

  if (!appointment) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }

  if (req.user!.role === 'PATIENT' && appointment.patientId !== req.user!.patientId) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  res.json({ appointment });
});

appointmentsRouter.patch(
  '/:id/check-in',
  authorizeRoles('RECEPTIONIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const existing = await prisma.appointment.findUnique({
      where: { id: req.params.id },
      include: { patient: true, doctor: true },
    });

    if (!existing) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (existing.status !== 'BOOKED') {
      res.status(400).json({
        error: `Cannot check in appointment with current status '${existing.status}'. Only BOOKED appointments can be checked in.`,
      });
      return;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const lastQueue = await tx.appointment.aggregate({
        where: {
          appointmentDate: existing.appointmentDate,
          queuePosition: { not: null },
        },
        _max: { queuePosition: true },
      });
      const nextPos = (lastQueue._max.queuePosition ?? 0) + 1;

      return tx.appointment.update({
        where: { id: existing.id },
        data: {
          status: 'CHECKED_IN',
          checkedInAt: new Date(),
          queuePosition: nextPos,
        },
        include: {
          patient: true,
          doctor: { select: { id: true, fullName: true, specialization: true } },
        },
      });
    });

    await recordAuditLog({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'APPOINTMENT_CHECKED_IN',
      entityType: 'Appointment',
      entityId: updated.id,
      previousValues: { status: existing.status },
      updatedValues: { status: updated.status, queuePosition: updated.queuePosition },
      ipAddress: req.ip,
    });

    const smsResult = await smsService.sendPatientCheckedIn({
      patientId: existing.patientId,
      appointmentId: updated.id,
      appointmentNumber: updated.appointmentNumber,
      phoneNumber: existing.patient.normalizedPhone,
      doctorName: existing.doctor.fullName,
      queuePosition: updated.queuePosition ?? 1,
    });

    clinicSyncBus.publish({
      topic: 'APPOINTMENT_CHECKED_IN',
      summary: `${existing.patient.legalName} checked in at Reception (Queue #${updated.queuePosition ?? 1}) for ${existing.doctor.fullName}.`,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      patientId: existing.patientId,
      doctorId: existing.doctorId,
      appointmentId: updated.id,
    });

    res.json({ appointment: updated, smsNotification: smsResult.log });
  }
);

appointmentsRouter.patch(
  '/:id/summon',
  authorizeRoles('DOCTOR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const existing = await prisma.appointment.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (existing.status !== 'CHECKED_IN') {
      res.status(400).json({
        error: `Cannot summon patient from status '${existing.status}'. Patient must be CHECKED_IN first.`,
      });
      return;
    }

    const updated = await prisma.appointment.update({
      where: { id: existing.id },
      data: {
        status: 'IN_CONSULTATION',
        summonedAt: new Date(),
      },
      include: {
        patient: true,
        doctor: { select: { id: true, fullName: true, specialization: true } },
      },
    });

    await recordAuditLog({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'PATIENT_SUMMONED_TO_CONSULTATION',
      entityType: 'Appointment',
      entityId: updated.id,
      previousValues: { status: existing.status },
      updatedValues: { status: updated.status },
      ipAddress: req.ip,
    });

    await smsService.sendPatientSummoned({
      patientId: updated.patientId,
      appointmentId: updated.id,
      appointmentNumber: updated.appointmentNumber,
      phoneNumber: updated.patient.normalizedPhone,
      doctorName: req.user!.fullName,
    });

    clinicSyncBus.publish({
      topic: 'PATIENT_SUMMONED',
      summary: `${req.user!.fullName} summoned ${updated.patient.legalName} into consultation (${updated.appointmentNumber}).`,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      patientId: updated.patientId,
      doctorId: updated.doctorId,
      appointmentId: updated.id,
    });

    res.json({ appointment: updated });
  }
);

appointmentsRouter.patch(
  '/:id/complete',
  authorizeRoles('DOCTOR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const existing = await prisma.appointment.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (existing.status !== 'IN_CONSULTATION') {
      res.status(400).json({
        error: `Only IN_CONSULTATION appointments can be completed (current: '${existing.status}').`,
      });
      return;
    }

    const updated = await prisma.appointment.update({
      where: { id: existing.id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
      },
      include: {
        patient: true,
        doctor: { select: { id: true, fullName: true, specialization: true } },
      },
    });

    await recordAuditLog({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'APPOINTMENT_COMPLETED',
      entityType: 'Appointment',
      entityId: updated.id,
      previousValues: { status: existing.status },
      updatedValues: { status: updated.status },
      ipAddress: req.ip,
    });

    clinicSyncBus.publish({
      topic: 'APPOINTMENT_COMPLETED',
      summary: `${req.user!.fullName} completed consultation for ${updated.patient.legalName} (${updated.appointmentNumber}).`,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      patientId: updated.patientId,
      doctorId: updated.doctorId,
      appointmentId: updated.id,
    });

    res.json({ appointment: updated });
  }
);

appointmentsRouter.patch(
  '/:id/cancel',
  authorizeRoles('PATIENT', 'RECEPTIONIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const existing = await prisma.appointment.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }

    if (req.user!.role === 'PATIENT') {
      if (existing.patientId !== req.user!.patientId) {
        res.status(403).json({ error: 'You can only cancel your own appointments.' });
        return;
      }
      if (existing.status !== 'BOOKED') {
        res.status(400).json({ error: 'Only BOOKED appointments can be cancelled by patients.' });
        return;
      }
    } else if (!['BOOKED', 'CHECKED_IN'].includes(existing.status)) {
      res.status(400).json({
        error: `Cannot cancel appointment with status '${existing.status}'.`,
      });
      return;
    }

    const cancelReason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim()
        : 'Cancelled by user';

    const updated = await prisma.appointment.update({
      where: { id: existing.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelReason,
      },
    });

    await recordAuditLog({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'APPOINTMENT_CANCELLED',
      entityType: 'Appointment',
      entityId: updated.id,
      reason: cancelReason,
      previousValues: { status: existing.status },
      updatedValues: { status: updated.status },
      ipAddress: req.ip,
    });

    clinicSyncBus.publish({
      topic: 'APPOINTMENT_CANCELLED',
      summary: `Appointment ${updated.appointmentNumber} was cancelled by ${req.user!.fullName}.`,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      patientId: updated.patientId,
      doctorId: updated.doctorId,
      appointmentId: updated.id,
    });

    res.json({ appointment: updated });
  }
);
