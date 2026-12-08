import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { authenticate, authorizeRoles, AuthRequest } from '../middleware/auth.middleware';
import { recordAuditLog } from '../services/audit.service';

export const adminRouter = Router();

adminRouter.use(authenticate, authorizeRoles('ADMIN'));

const createUserSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  role: z.enum(['PATIENT', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST', 'ADMIN']),
  fullName: z.string().trim().min(2),
  staffId: z.string().trim().optional(),
  department: z.string().trim().optional(),
  specialization: z.string().trim().optional(),
});

const updateUserSchema = z.object({
  role: z.enum(['PATIENT', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST', 'ADMIN']).optional(),
  fullName: z.string().trim().min(2).optional(),
  department: z.string().trim().optional(),
  specialization: z.string().trim().optional(),
  isActive: z.boolean().optional(),
});

adminRouter.get('/dashboard', async (_req: AuthRequest, res: Response) => {
  const today = new Date().toISOString().slice(0, 10);

  const [
    totalUsers,
    totalPatients,
    todayAppointments,
    totalAppointments,
    totalConsultations,
    totalAmendments,
    pendingPrescriptions,
    fulfilledPrescriptions,
    medicines,
    totalSms,
    recentAudits,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.patient.count(),
    prisma.appointment.count({ where: { appointmentDate: today } }),
    prisma.appointment.count(),
    prisma.consultation.count(),
    prisma.consultationAmendment.count(),
    prisma.prescription.count({
      where: { status: { in: ['PENDING', 'PARTIALLY_DISPENSED', 'PENDING_BACKORDER'] } },
    }),
    prisma.prescription.count({ where: { status: 'FULFILLED' } }),
    prisma.medicine.findMany({ select: { availableQuantity: true, reorderThreshold: true } }),
    prisma.sMSLog.count(),
    prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 15,
      include: { user: { select: { fullName: true, email: true } } },
    }),
  ]);

  const lowStockCount = medicines.filter((m) => m.availableQuantity <= m.reorderThreshold).length;

  res.json({
    metrics: {
      totalUsers,
      totalPatients,
      todayAppointments,
      totalAppointments,
      totalConsultations,
      totalAmendments,
      pendingPrescriptions,
      fulfilledPrescriptions,
      lowStockCount,
      totalMedicines: medicines.length,
      totalSms,
    },
    smsProviderMode: (process.env.SMS_PROVIDER || env.SMS_PROVIDER).toUpperCase(),
    recentAudits,
  });
});

adminRouter.get('/users', async (_req: AuthRequest, res: Response) => {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      email: true,
      role: true,
      fullName: true,
      staffId: true,
      department: true,
      specialization: true,
      isActive: true,
      createdAt: true,
      patientProfile: { select: { patientNumber: true, campusId: true } },
    },
    orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
  });

  res.json({ users });
});

adminRouter.post('/users', async (req: AuthRequest, res: Response) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user payload.' });
    return;
  }

  const data = parsed.data;
  const emailLower = data.email.toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email: emailLower } });
  if (exists) {
    res.status(409).json({ error: 'A user with this email already exists.' });
    return;
  }

  if (data.staffId) {
    const staffExists = await prisma.user.findUnique({ where: { staffId: data.staffId } });
    if (staffExists) {
      res.status(409).json({ error: 'Staff ID is already assigned to another account.' });
      return;
    }
  }

  const passwordHash = await bcrypt.hash(data.password, env.BCRYPT_ROUNDS);
  const created = await prisma.user.create({
    data: {
      email: emailLower,
      passwordHash,
      role: data.role,
      fullName: data.fullName,
      staffId: data.staffId || null,
      department: data.department || null,
      specialization: data.specialization || null,
    },
    select: {
      id: true,
      email: true,
      role: true,
      fullName: true,
      staffId: true,
      department: true,
      specialization: true,
      isActive: true,
      createdAt: true,
    },
  });

  await recordAuditLog({
    userId: req.user!.id,
    userRole: req.user!.role,
    action: 'ADMIN_USER_CREATED',
    entityType: 'User',
    entityId: created.id,
    updatedValues: { email: created.email, role: created.role },
    ipAddress: req.ip,
  });

  res.status(201).json({ user: created });
});

adminRouter.patch('/users/:id', async (req: AuthRequest, res: Response) => {
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update.' });
    return;
  }

  const existing = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (existing.id === req.user!.id && parsed.data.isActive === false) {
    res.status(400).json({ error: 'Administrators cannot deactivate their own active account.' });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: existing.id },
    data: parsed.data,
    select: {
      id: true,
      email: true,
      role: true,
      fullName: true,
      staffId: true,
      department: true,
      specialization: true,
      isActive: true,
    },
  });

  await recordAuditLog({
    userId: req.user!.id,
    userRole: req.user!.role,
    action: 'ADMIN_USER_UPDATED',
    entityType: 'User',
    entityId: updated.id,
    previousValues: { role: existing.role, isActive: existing.isActive },
    updatedValues: { role: updated.role, isActive: updated.isActive },
    ipAddress: req.ip,
  });

  res.json({ user: updated });
});

adminRouter.get('/audit-logs', async (req: AuthRequest, res: Response) => {
  const entityType = req.query.entityType ? String(req.query.entityType) : undefined;
  const logs = await prisma.auditLog.findMany({
    where: entityType && entityType !== 'ALL' ? { entityType } : undefined,
    include: {
      user: { select: { id: true, fullName: true, email: true, role: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 150,
  });
  res.json({ logs });
});

adminRouter.get('/appointments', async (_req: AuthRequest, res: Response) => {
  const appointments = await prisma.appointment.findMany({
    include: {
      patient: { select: { patientNumber: true, legalName: true, category: true } },
      doctor: { select: { fullName: true } },
    },
    orderBy: [{ appointmentDate: 'desc' }, { startTime: 'desc' }],
    take: 100,
  });

  const byStatus = appointments.reduce<Record<string, number>>((acc, a) => {
    acc[a.status] = (acc[a.status] || 0) + 1;
    return acc;
  }, {});

  res.json({ appointments, byStatus });
});

adminRouter.get('/clinical-statistics', async (_req: AuthRequest, res: Response) => {
  const [consultations, diagnoses, amendments] = await Promise.all([
    prisma.consultation.findMany({
      include: { doctor: { select: { fullName: true } } },
    }),
    prisma.diagnosis.findMany(),
    prisma.consultationAmendment.count(),
  ]);

  const byIcd10 = new Map<string, { code: string; description: string; count: number }>();
  for (const d of diagnoses) {
    const existing = byIcd10.get(d.icd10Code);
    if (existing) {
      existing.count += 1;
    } else {
      byIcd10.set(d.icd10Code, { code: d.icd10Code, description: d.description, count: 1 });
    }
  }

  const topDiagnoses = [...byIcd10.values()].sort((a, b) => b.count - a.count).slice(0, 10);

  const byDoctorMap = new Map<string, number>();
  for (const c of consultations) {
    byDoctorMap.set(c.doctor.fullName, (byDoctorMap.get(c.doctor.fullName) || 0) + 1);
  }

  res.json({
    totalConsultations: consultations.length,
    finalizedConsultations: consultations.filter((c) => c.status === 'FINALIZED').length,
    draftConsultations: consultations.filter((c) => c.status === 'DRAFT').length,
    totalAmendments: amendments,
    topDiagnoses,
    consultationsByDoctor: [...byDoctorMap.entries()].map(([doctorName, count]) => ({
      doctorName,
      count,
    })),
  });
});

adminRouter.get('/pharmacy-statistics', async (_req: AuthRequest, res: Response) => {
  const [prescriptions, medicines, dispensingRecords] = await Promise.all([
    prisma.prescription.findMany({ select: { status: true } }),
    prisma.medicine.findMany(),
    prisma.dispensingRecord.findMany({
      include: { medicine: { select: { name: true, medicineCode: true } } },
    }),
  ]);

  const byStatus = prescriptions.reduce<Record<string, number>>((acc, p) => {
    acc[p.status] = (acc[p.status] || 0) + 1;
    return acc;
  }, {});

  const lowStockMedicines = medicines.filter((m) => m.availableQuantity <= m.reorderThreshold);
  const totalUnitsDispensed = dispensingRecords.reduce((sum, r) => sum + r.quantityDispensed, 0);

  res.json({
    totalPrescriptions: prescriptions.length,
    prescriptionsByStatus: byStatus,
    totalMedicines: medicines.length,
    lowStockCount: lowStockMedicines.length,
    lowStockMedicines,
    totalDispensingEvents: dispensingRecords.length,
    totalUnitsDispensed,
  });
});
