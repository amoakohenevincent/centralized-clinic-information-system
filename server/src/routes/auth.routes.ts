import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { authenticate, AuthRequest, signToken } from '../middleware/auth.middleware';
import { normalizeGhanaianPhoneNumber } from '../services/sms/phone-number.util';
import { generatePatientNumber } from '../utils/identifiers';
import { recordAuditLog } from '../services/audit.service';
import { clinicSyncBus } from '../services/sync-bus.service';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters long.'),
  legalName: z.string().trim().min(2, 'Legal name is required.'),
  preferredName: z.string().trim().optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be YYYY-MM-DD.'),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']),
  phone: z.string().trim().min(9, 'Valid Ghanaian phone number is required.'),
  address: z.string().trim().min(3, 'Campus or residential address is required.'),
  campusId: z.string().trim().min(3, 'Campus identification number is required.'),
  category: z.enum(['STUDENT', 'STAFF']),
  emergencyContactName: z.string().trim().min(2, 'Emergency contact name is required.'),
  emergencyContactPhone: z.string().trim().min(9, 'Emergency contact phone is required.'),
  bloodGroup: z.string().trim().optional(),
  allergies: z.string().trim().optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

authRouter.post('/register', async (req, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Validation failed.',
      details: parsed.error.issues,
    });
    return;
  }

  const data = parsed.data;
  const emailLower = data.email.toLowerCase();

  const phoneCheck = normalizeGhanaianPhoneNumber(data.phone);
  if (!phoneCheck.valid || !phoneCheck.normalized) {
    res.status(400).json({ error: phoneCheck.error });
    return;
  }

  const emergencyPhoneCheck = normalizeGhanaianPhoneNumber(data.emergencyContactPhone);
  if (!emergencyPhoneCheck.valid || !emergencyPhoneCheck.normalized) {
    res.status(400).json({
      error: `Emergency contact phone invalid: ${emergencyPhoneCheck.error}`,
    });
    return;
  }

  const existingUser = await prisma.user.findUnique({ where: { email: emailLower } });
  if (existingUser) {
    res.status(409).json({ error: 'An account with this email address already exists.' });
    return;
  }

  const existingCampus = await prisma.patient.findUnique({
    where: { campusId: data.campusId.toUpperCase() },
  });
  if (existingCampus) {
    res.status(409).json({
      error: 'A patient record with this Campus ID already exists. Please contact reception if you already visited as a walk-in.',
    });
    return;
  }

  const passwordHash = await bcrypt.hash(data.password, env.BCRYPT_ROUNDS);

  const created = await prisma.$transaction(async (tx) => {
    const patientNumber = await generatePatientNumber(tx as unknown as typeof prisma);
    const user = await tx.user.create({
      data: {
        email: emailLower,
        passwordHash,
        role: 'PATIENT',
        fullName: data.legalName,
        department: data.category === 'STUDENT' ? 'Student Body' : 'University Staff',
      },
    });

    const patient = await tx.patient.create({
      data: {
        patientNumber,
        userId: user.id,
        legalName: data.legalName,
        preferredName: data.preferredName || null,
        dateOfBirth: data.dateOfBirth,
        gender: data.gender,
        phone: data.phone,
        normalizedPhone: phoneCheck.normalized!,
        address: data.address,
        campusId: data.campusId.toUpperCase(),
        category: data.category,
        emergencyContactName: data.emergencyContactName,
        emergencyContactPhone: emergencyPhoneCheck.normalized!,
        bloodGroup: data.bloodGroup || null,
        allergies: data.allergies || null,
      },
    });

    return { user, patient };
  });

  await recordAuditLog({
    userId: created.user.id,
    userRole: 'PATIENT',
    action: 'PATIENT_SELF_REGISTERED',
    entityType: 'Patient',
    entityId: created.patient.id,
    updatedValues: {
      patientNumber: created.patient.patientNumber,
      campusId: created.patient.campusId,
    },
    ipAddress: req.ip,
  });

  const token = signToken(created.user);

  clinicSyncBus.publish({
    topic: 'PATIENT_UPDATED',
    summary: `New student/staff account registered: ${created.patient.legalName} (${created.patient.patientNumber}).`,
    actorRole: 'PATIENT',
    actorName: created.patient.legalName,
    patientId: created.patient.id,
  });

  res.status(201).json({
    token,
    user: {
      id: created.user.id,
      email: created.user.email,
      role: created.user.role,
      fullName: created.user.fullName,
      patientId: created.patient.id,
      patientNumber: created.patient.patientNumber,
    },
    patient: created.patient,
  });
});

authRouter.post('/login', async (req, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    return;
  }

  const emailLower = parsed.data.email.toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email: emailLower },
    include: { patientProfile: true },
  });

  if (!user) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (!user.isActive) {
    res.status(403).json({ error: 'This account has been deactivated. Contact the clinic administrator.' });
    return;
  }

  const validPassword = await bcrypt.compare(parsed.data.password, user.passwordHash);
  if (!validPassword) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = signToken(user);

  await recordAuditLog({
    userId: user.id,
    userRole: user.role,
    action: 'USER_LOGIN',
    entityType: 'User',
    entityId: user.id,
    ipAddress: req.ip,
  });

  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      staffId: user.staffId,
      department: user.department,
      specialization: user.specialization,
      patientId: user.patientProfile?.id ?? null,
      patientNumber: user.patientProfile?.patientNumber ?? null,
    },
  });
});

authRouter.post('/logout', authenticate, async (req: AuthRequest, res: Response) => {
  if (req.user) {
    await recordAuditLog({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'USER_LOGOUT',
      entityType: 'User',
      entityId: req.user.id,
      ipAddress: req.ip,
    });
  }
  res.json({ message: 'Signed out successfully.' });
});

authRouter.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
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
      patientProfile: true,
    },
  });

  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  res.json({
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      staffId: user.staffId,
      department: user.department,
      specialization: user.specialization,
      patientId: user.patientProfile?.id ?? null,
      patientNumber: user.patientProfile?.patientNumber ?? null,
    },
    patient: user.patientProfile,
  });
});

authRouter.get('/doctors', authenticate, async (_req: AuthRequest, res: Response) => {
  const doctors = await prisma.user.findMany({
    where: { role: 'DOCTOR', isActive: true },
    select: {
      id: true,
      fullName: true,
      staffId: true,
      department: true,
      specialization: true,
    },
    orderBy: [{ staffId: 'asc' }, { fullName: 'asc' }],
  });
  res.json({ doctors });
});
