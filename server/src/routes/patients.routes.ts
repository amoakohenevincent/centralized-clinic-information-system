import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, authorizeRoles, AuthRequest } from '../middleware/auth.middleware';
import { normalizeGhanaianPhoneNumber } from '../services/sms/phone-number.util';
import { generatePatientNumber } from '../utils/identifiers';
import { recordAuditLog } from '../services/audit.service';
import { clinicSyncBus } from '../services/sync-bus.service';

export const patientsRouter = Router();

patientsRouter.use(authenticate);

const createPatientSchema = z.object({
  legalName: z.string().trim().min(2, 'Legal name is required.'),
  preferredName: z.string().trim().optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be YYYY-MM-DD.'),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']),
  phone: z.string().trim().min(9, 'Valid Ghanaian phone number is required.'),
  address: z.string().trim().min(3, 'Address is required.'),
  campusId: z.string().trim().min(3, 'Campus ID is required.'),
  category: z.enum(['STUDENT', 'STAFF']),
  emergencyContactName: z.string().trim().min(2, 'Emergency contact name is required.'),
  emergencyContactPhone: z.string().trim().min(9, 'Emergency contact phone is required.'),
  bloodGroup: z.string().trim().optional(),
  allergies: z.string().trim().optional(),
  confirmNoDuplicate: z.boolean().optional(),
});

const patientSelfUpdateSchema = z.object({
  preferredName: z.string().trim().optional(),
  phone: z.string().trim().min(9).optional(),
  address: z.string().trim().min(3).optional(),
  emergencyContactName: z.string().trim().min(2).optional(),
  emergencyContactPhone: z.string().trim().min(9).optional(),
});

const staffUpdatePatientSchema = patientSelfUpdateSchema.extend({
  legalName: z.string().trim().min(2).optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional(),
  category: z.enum(['STUDENT', 'STAFF']).optional(),
  bloodGroup: z.string().trim().optional(),
  allergies: z.string().trim().optional(),
});

async function findPotentialDuplicates(params: {
  legalName?: string;
  campusId?: string;
  phone?: string;
  dateOfBirth?: string;
}) {
  const conditions: Record<string, unknown>[] = [];

  if (params.campusId?.trim()) {
    conditions.push({ campusId: params.campusId.trim().toUpperCase() });
  }

  if (params.phone?.trim()) {
    const normalized = normalizeGhanaianPhoneNumber(params.phone);
    if (normalized.valid && normalized.normalized) {
      conditions.push({ normalizedPhone: normalized.normalized });
    }
    conditions.push({ phone: params.phone.trim() });
  }

  if (params.legalName?.trim()) {
    const trimmedName = params.legalName.trim();
    if (params.dateOfBirth?.trim()) {
      conditions.push({
        AND: [{ legalName: trimmedName }, { dateOfBirth: params.dateOfBirth.trim() }],
      });
    } else {
      conditions.push({ legalName: { contains: trimmedName } });
    }
  }

  if (conditions.length === 0) return [];

  return prisma.patient.findMany({
    where: { OR: conditions },
    select: {
      id: true,
      patientNumber: true,
      legalName: true,
      preferredName: true,
      dateOfBirth: true,
      campusId: true,
      normalizedPhone: true,
      category: true,
    },
    take: 10,
  });
}

patientsRouter.get(
  '/search',
  authorizeRoles('RECEPTIONIST', 'DOCTOR', 'PHARMACIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      const recent = await prisma.patient.findMany({
        orderBy: { createdAt: 'desc' },
        take: 25,
      });
      res.json({ patients: recent });
      return;
    }

    const normalizedAttempt = normalizeGhanaianPhoneNumber(q);
    const orFilters: Record<string, unknown>[] = [
      { legalName: { contains: q } },
      { preferredName: { contains: q } },
      { campusId: { contains: q.toUpperCase() } },
      { patientNumber: { contains: q.toUpperCase() } },
      { phone: { contains: q } },
      { normalizedPhone: { contains: q } },
    ];

    if (normalizedAttempt.valid && normalizedAttempt.normalized) {
      orFilters.push({ normalizedPhone: normalizedAttempt.normalized });
    }

    const patients = await prisma.patient.findMany({
      where: { OR: orFilters },
      orderBy: { legalName: 'asc' },
      take: 30,
    });

    res.json({ patients });
  }
);

patientsRouter.post(
  '/check-duplicates',
  authorizeRoles('RECEPTIONIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const { legalName, campusId, phone, dateOfBirth } = req.body as {
      legalName?: string;
      campusId?: string;
      phone?: string;
      dateOfBirth?: string;
    };
    const matches = await findPotentialDuplicates({ legalName, campusId, phone, dateOfBirth });
    res.json({
      hasPotentialDuplicates: matches.length > 0,
      matches,
    });
  }
);

patientsRouter.post(
  '/',
  authorizeRoles('RECEPTIONIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const parsed = createPatientSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid patient registration payload.',
        details: parsed.error.issues,
      });
      return;
    }

    const data = parsed.data;
    const phoneCheck = normalizeGhanaianPhoneNumber(data.phone);
    if (!phoneCheck.valid || !phoneCheck.normalized) {
      res.status(400).json({ error: phoneCheck.error });
      return;
    }

    const emergencyCheck = normalizeGhanaianPhoneNumber(data.emergencyContactPhone);
    if (!emergencyCheck.valid || !emergencyCheck.normalized) {
      res.status(400).json({ error: `Emergency contact phone invalid: ${emergencyCheck.error}` });
      return;
    }

    const campusUpper = data.campusId.toUpperCase();
    const existingCampus = await prisma.patient.findUnique({ where: { campusId: campusUpper } });
    if (existingCampus) {
      res.status(409).json({
        error: 'A patient with this Campus ID is already registered. Duplicate records cannot be merged automatically.',
        possibleDuplicates: [existingCampus],
      });
      return;
    }

    // Duplicate screening on phone or name + DOB before creating record
    if (!data.confirmNoDuplicate) {
      const potentialDuplicates = await findPotentialDuplicates({
        legalName: data.legalName,
        phone: phoneCheck.normalized,
        dateOfBirth: data.dateOfBirth,
      });
      if (potentialDuplicates.length > 0) {
        res.status(409).json({
          error:
            'Potential duplicate patient record(s) detected. Review matching records before confirming registration.',
          requiresConfirmation: true,
          possibleDuplicates: potentialDuplicates,
        });
        return;
      }
    }

    const patientNumber = await generatePatientNumber(prisma);
    const patient = await prisma.patient.create({
      data: {
        patientNumber,
        legalName: data.legalName,
        preferredName: data.preferredName || null,
        dateOfBirth: data.dateOfBirth,
        gender: data.gender,
        phone: data.phone,
        normalizedPhone: phoneCheck.normalized,
        address: data.address,
        campusId: campusUpper,
        category: data.category,
        emergencyContactName: data.emergencyContactName,
        emergencyContactPhone: emergencyCheck.normalized,
        bloodGroup: data.bloodGroup || null,
        allergies: data.allergies || null,
      },
    });

    await recordAuditLog({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'PATIENT_REGISTERED_WALKIN',
      entityType: 'Patient',
      entityId: patient.id,
      updatedValues: { patientNumber: patient.patientNumber, campusId: patient.campusId },
      ipAddress: req.ip,
    });

    clinicSyncBus.publish({
      topic: 'PATIENT_UPDATED',
      summary: `New walk-in patient registered: ${patient.legalName} (${patient.patientNumber}).`,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      patientId: patient.id,
    });

    res.status(201).json({ patient });
  }
);

patientsRouter.get('/', async (req: AuthRequest, res: Response) => {
  if (req.user!.role === 'PATIENT') {
    const own = req.user!.patientId
      ? await prisma.patient.findMany({ where: { id: req.user!.patientId } })
      : [];
    res.json({ patients: own });
    return;
  }

  const patients = await prisma.patient.findMany({
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({ patients });
});

patientsRouter.get('/:id', async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  if (req.user!.role === 'PATIENT' && req.user!.patientId !== id) {
    res.status(403).json({ error: 'Access denied. Patients may only view their own profile.' });
    return;
  }

  const canSeeClinical = ['DOCTOR', 'ADMIN', 'PATIENT'].includes(req.user!.role);

  const patient = await prisma.patient.findUnique({
    where: { id },
    include: {
      appointments: {
        orderBy: [{ appointmentDate: 'desc' }, { startTime: 'desc' }],
        include: {
          doctor: { select: { id: true, fullName: true, specialization: true } },
        },
        take: 20,
      },
      consultations: canSeeClinical
        ? {
            orderBy: { createdAt: 'desc' },
            include: {
              doctor: { select: { id: true, fullName: true } },
              vitalSigns: true,
              diagnoses: true,
              amendments: {
                orderBy: { createdAt: 'desc' },
                include: { amendedBy: { select: { id: true, fullName: true } } },
              },
            },
            take: 20,
          }
        : false,
      prescriptions: ['DOCTOR', 'PHARMACIST', 'ADMIN', 'PATIENT'].includes(req.user!.role)
        ? {
            orderBy: { createdAt: 'desc' },
            include: {
              doctor: { select: { id: true, fullName: true } },
              items: true,
            },
            take: 20,
          }
        : false,
    },
  });

  if (!patient) {
    res.status(404).json({ error: 'Patient record not found.' });
    return;
  }

  res.json({ patient });
});

patientsRouter.put('/:id', async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const user = req.user!;

  const existing = await prisma.patient.findUnique({ where: { id } });
  if (!existing) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }

  if (user.role === 'PATIENT') {
    if (user.patientId !== id) {
      res.status(403).json({ error: 'Access denied. You can only update your own personal details.' });
      return;
    }

    const parsed = patientSelfUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
      return;
    }

    const updateData: Record<string, unknown> = {};
    if (parsed.data.preferredName !== undefined) updateData.preferredName = parsed.data.preferredName || null;
    if (parsed.data.address !== undefined) updateData.address = parsed.data.address;
    if (parsed.data.emergencyContactName !== undefined) {
      updateData.emergencyContactName = parsed.data.emergencyContactName;
    }
    if (parsed.data.phone !== undefined) {
      const check = normalizeGhanaianPhoneNumber(parsed.data.phone);
      if (!check.valid || !check.normalized) {
        res.status(400).json({ error: check.error });
        return;
      }
      updateData.phone = parsed.data.phone;
      updateData.normalizedPhone = check.normalized;
    }
    if (parsed.data.emergencyContactPhone !== undefined) {
      const check = normalizeGhanaianPhoneNumber(parsed.data.emergencyContactPhone);
      if (!check.valid || !check.normalized) {
        res.status(400).json({ error: `Emergency contact phone invalid: ${check.error}` });
        return;
      }
      updateData.emergencyContactPhone = check.normalized;
    }

    const updated = await prisma.patient.update({
      where: { id },
      data: updateData,
    });

    await recordAuditLog({
      userId: user.id,
      userRole: user.role,
      action: 'PATIENT_PROFILE_UPDATED',
      entityType: 'Patient',
      entityId: id,
      previousValues: {
        preferredName: existing.preferredName,
        phone: existing.normalizedPhone,
        address: existing.address,
      },
      updatedValues: updateData,
      ipAddress: req.ip,
    });

    clinicSyncBus.publish({
      topic: 'PATIENT_UPDATED',
      summary: `${updated.legalName} updated personal contact details.`,
      actorRole: user.role,
      actorName: user.fullName,
      patientId: updated.id,
    });

    res.json({ patient: updated });
    return;
  }

  if (!['RECEPTIONIST', 'DOCTOR', 'ADMIN'].includes(user.role)) {
    res.status(403).json({ error: 'You are not authorized to modify patient records.' });
    return;
  }

  const parsed = staffUpdatePatientSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
    return;
  }

  const updateData: Record<string, unknown> = { ...parsed.data };
  // Only doctors/admins may update clinical profile fields like bloodGroup/allergies
  if (user.role === 'RECEPTIONIST') {
    delete updateData.bloodGroup;
    delete updateData.allergies;
  }

  if (parsed.data.phone) {
    const check = normalizeGhanaianPhoneNumber(parsed.data.phone);
    if (!check.valid || !check.normalized) {
      res.status(400).json({ error: check.error });
      return;
    }
    updateData.normalizedPhone = check.normalized;
  }

  if (parsed.data.emergencyContactPhone) {
    const check = normalizeGhanaianPhoneNumber(parsed.data.emergencyContactPhone);
    if (!check.valid || !check.normalized) {
      res.status(400).json({ error: check.error });
      return;
    }
    updateData.emergencyContactPhone = check.normalized;
  }

  const updated = await prisma.patient.update({
    where: { id },
    data: updateData,
  });

  await recordAuditLog({
    userId: user.id,
    userRole: user.role,
    action: 'PATIENT_RECORD_UPDATED_BY_STAFF',
    entityType: 'Patient',
    entityId: id,
    updatedValues: updateData,
    ipAddress: req.ip,
  });

  clinicSyncBus.publish({
    topic: 'PATIENT_UPDATED',
    summary: `${user.fullName} updated patient record for ${updated.legalName}.`,
    actorRole: user.role,
    actorName: user.fullName,
    patientId: updated.id,
  });

  res.json({ patient: updated });
});
