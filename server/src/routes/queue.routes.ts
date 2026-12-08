import { Router, Response } from 'express';
import { prisma } from '../config/prisma';
import { authenticate, authorizeRoles, AuthRequest } from '../middleware/auth.middleware';
import { recordAuditLog } from '../services/audit.service';
import { clinicSyncBus } from '../services/sync-bus.service';

export const queueRouter = Router();

queueRouter.use(authenticate);

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

queueRouter.get(
  '/today',
  authorizeRoles('RECEPTIONIST', 'DOCTOR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const date = req.query.date ? String(req.query.date) : getTodayIso();

    const items = await prisma.appointment.findMany({
      where: {
        appointmentDate: date,
        status: { in: ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED'] },
      },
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
            allergies: true,
          },
        },
        doctor: {
          select: { id: true, fullName: true, specialization: true },
        },
        consultation: {
          select: { id: true, status: true },
        },
      },
      orderBy: [{ queuePosition: 'asc' }, { startTime: 'asc' }],
    });

    items.sort((a, b) => {
      const aPos = a.queuePosition ?? Number.MAX_SAFE_INTEGER;
      const bPos = b.queuePosition ?? Number.MAX_SAFE_INTEGER;
      if (aPos !== bPos) return aPos - bPos;
      return a.startTime.localeCompare(b.startTime);
    });

    res.json({ date, queue: items });
  }
);

queueRouter.get(
  '/doctor/:doctorId',
  authorizeRoles('DOCTOR', 'RECEPTIONIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const { doctorId } = req.params;
    const date = req.query.date ? String(req.query.date) : getTodayIso();

    const items = await prisma.appointment.findMany({
      where: {
        doctorId,
        appointmentDate: date,
        status: { in: ['CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'BOOKED'] },
      },
      include: {
        patient: {
          select: {
            id: true,
            patientNumber: true,
            legalName: true,
            preferredName: true,
            campusId: true,
            category: true,
            dateOfBirth: true,
            gender: true,
            allergies: true,
            bloodGroup: true,
          },
        },
        doctor: {
          select: { id: true, fullName: true, specialization: true },
        },
        consultation: {
          select: { id: true, status: true },
        },
      },
      orderBy: [{ queuePosition: 'asc' }, { startTime: 'asc' }],
    });

    items.sort((a, b) => {
      const aPos = a.queuePosition ?? Number.MAX_SAFE_INTEGER;
      const bPos = b.queuePosition ?? Number.MAX_SAFE_INTEGER;
      if (aPos !== bPos) return aPos - bPos;
      return a.startTime.localeCompare(b.startTime);
    });

    res.json({ date, doctorId, queue: items });
  }
);

const VALID_TRANSITIONS: Record<string, string[]> = {
  BOOKED: ['CHECKED_IN', 'CANCELLED'],
  CHECKED_IN: ['IN_CONSULTATION', 'CANCELLED'],
  IN_CONSULTATION: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

queueRouter.patch(
  '/:id/status',
  authorizeRoles('RECEPTIONIST', 'DOCTOR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const nextStatus = String(req.body?.status || '').toUpperCase();
    const existing = await prisma.appointment.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: 'Queue entry not found.' });
      return;
    }

    const allowed = VALID_TRANSITIONS[existing.status] || [];
    if (!allowed.includes(nextStatus)) {
      res.status(400).json({
        error: `Invalid queue transition from '${existing.status}' to '${nextStatus}'.`,
      });
      return;
    }

    if (
      (nextStatus === 'IN_CONSULTATION' || nextStatus === 'COMPLETED') &&
      req.user!.role === 'RECEPTIONIST'
    ) {
      res.status(403).json({
        error: 'Receptionists cannot summon patients into clinical consultation or finalize encounters.',
      });
      return;
    }

    const updateData: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === 'CHECKED_IN') {
      const lastQueue = await prisma.appointment.aggregate({
        where: { appointmentDate: existing.appointmentDate, queuePosition: { not: null } },
        _max: { queuePosition: true },
      });
      updateData.checkedInAt = new Date();
      updateData.queuePosition = (lastQueue._max.queuePosition ?? 0) + 1;
    } else if (nextStatus === 'IN_CONSULTATION') {
      updateData.summonedAt = new Date();
    } else if (nextStatus === 'COMPLETED') {
      updateData.completedAt = new Date();
    } else if (nextStatus === 'CANCELLED') {
      updateData.cancelledAt = new Date();
    }

    const updated = await prisma.appointment.update({
      where: { id: existing.id },
      data: updateData,
    });

    await recordAuditLog({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: `QUEUE_STATUS_${nextStatus}`,
      entityType: 'Appointment',
      entityId: updated.id,
      previousValues: { status: existing.status },
      updatedValues: { status: updated.status },
      ipAddress: req.ip,
    });

    clinicSyncBus.publish({
      topic: 'QUEUE_UPDATED',
      summary: `Queue entry ${updated.appointmentNumber} moved to ${nextStatus} by ${req.user!.fullName}.`,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      patientId: updated.patientId,
      doctorId: updated.doctorId,
      appointmentId: updated.id,
    });

    res.json({ appointment: updated });
  }
);
