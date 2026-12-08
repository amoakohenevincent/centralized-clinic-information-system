import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, authorizeRoles, AuthRequest } from '../middleware/auth.middleware';
import { calculateBmi } from '../utils/identifiers';
import { findIcd10ByCode, ICD10_DATASET } from '../data/icd10';
import { recordAuditLog } from '../services/audit.service';
import { clinicSyncBus } from '../services/sync-bus.service';

export const consultationsRouter = Router();

consultationsRouter.use(authenticate);

const vitalsSchema = z.object({
  systolicBp: z.number().int().min(50).max(260),
  diastolicBp: z.number().int().min(30).max(160),
  heartRate: z.number().int().min(30).max(220),
  temperatureC: z.number().min(33).max(43),
  spo2: z.number().min(50).max(100),
  heightCm: z.number().min(40).max(250),
  weightKg: z.number().min(2).max(300),
});

const diagnosisInputSchema = z.object({
  icd10Code: z.string().trim().min(2),
  diagnosisType: z.enum(['PRIMARY', 'SECONDARY', 'DIFFERENTIAL']),
  notes: z.string().trim().optional(),
});

const createConsultationSchema = z.object({
  appointmentId: z.string().min(1, 'Appointment ID is required.'),
  subjective: z.string().trim().min(5, 'Subjective notes (complaints & symptoms) are required.'),
  objective: z.string().trim().min(3, 'Objective examination notes are required.'),
  assessmentSummary: z.string().trim().min(3, 'Clinical assessment summary is required.'),
  plan: z.string().trim().min(3, 'Treatment plan is required.'),
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  followUpNotes: z.string().trim().optional(),
  finalize: z.boolean().optional(),
  vitals: vitalsSchema.optional(),
  diagnoses: z.array(diagnosisInputSchema).optional(),
});

const amendConsultationSchema = z.object({
  reason: z.string().trim().min(10, 'A clinical justification of at least 10 characters is required for amendments.'),
  fieldChanged: z.enum([
    'subjective',
    'objective',
    'assessmentSummary',
    'plan',
    'followUpDate',
    'followUpNotes',
  ]),
  updatedValue: z.string().trim().min(1, 'Updated value is required.'),
});

consultationsRouter.get('/icd10', async (req: AuthRequest, res: Response) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const filtered = q
    ? ICD10_DATASET.filter(
        (entry) =>
          entry.code.toLowerCase().includes(q) ||
          entry.description.toLowerCase().includes(q) ||
          entry.category.toLowerCase().includes(q)
      )
    : ICD10_DATASET;

  res.json({
    datasetNotice:
      'Validated WHO ICD-10 academic demonstration subset for campus primary care.',
    codes: filtered,
  });
});

consultationsRouter.post(
  '/',
  authorizeRoles('DOCTOR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const parsed = createConsultationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid consultation data.',
        details: parsed.error.issues,
      });
      return;
    }

    const data = parsed.data;
    const appointment = await prisma.appointment.findUnique({
      where: { id: data.appointmentId },
      include: { consultation: true },
    });

    if (!appointment) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }

    if (appointment.consultation && appointment.consultation.status === 'FINALIZED') {
      res.status(409).json({
        error:
          'This consultation is already finalized and locked. Use the controlled clinical amendment endpoint to record an audited amendment.',
      });
      return;
    }

    // Validate ICD-10 codes upfront against reference dataset
    const resolvedDiagnoses: Array<{
      icd10Code: string;
      description: string;
      diagnosisType: string;
      notes: string | null;
    }> = [];

    if (data.diagnoses && data.diagnoses.length > 0) {
      for (const diag of data.diagnoses) {
        const ref = findIcd10ByCode(diag.icd10Code);
        if (!ref) {
          res.status(400).json({
            error: `ICD-10 code '${diag.icd10Code}' is not present in the validated clinical reference dataset.`,
          });
          return;
        }
        resolvedDiagnoses.push({
          icd10Code: ref.code,
          description: ref.description,
          diagnosisType: diag.diagnosisType,
          notes: diag.notes || null,
        });
      }
    }

    let computedBmi: number | null = null;
    if (data.vitals) {
      if (data.vitals.systolicBp <= data.vitals.diastolicBp) {
        res.status(400).json({ error: 'Systolic blood pressure must be greater than diastolic blood pressure.' });
        return;
      }
      computedBmi = calculateBmi(data.vitals.weightKg, data.vitals.heightCm);
    }

    const shouldFinalize = Boolean(data.finalize);

    const consultation = await prisma.$transaction(async (tx) => {
      let record;
      if (appointment.consultation) {
        record = await tx.consultation.update({
          where: { id: appointment.consultation.id },
          data: {
            subjective: data.subjective,
            objective: data.objective,
            assessmentSummary: data.assessmentSummary,
            plan: data.plan,
            followUpDate: data.followUpDate || null,
            followUpNotes: data.followUpNotes || null,
            status: shouldFinalize ? 'FINALIZED' : 'DRAFT',
            finalizedAt: shouldFinalize ? new Date() : null,
          },
        });
      } else {
        record = await tx.consultation.create({
          data: {
            appointmentId: appointment.id,
            patientId: appointment.patientId,
            doctorId: req.user!.id,
            subjective: data.subjective,
            objective: data.objective,
            assessmentSummary: data.assessmentSummary,
            plan: data.plan,
            followUpDate: data.followUpDate || null,
            followUpNotes: data.followUpNotes || null,
            status: shouldFinalize ? 'FINALIZED' : 'DRAFT',
            finalizedAt: shouldFinalize ? new Date() : null,
          },
        });
      }

      if (data.vitals && computedBmi !== null) {
        await tx.vitalSigns.upsert({
          where: { consultationId: record.id },
          update: {
            systolicBp: data.vitals.systolicBp,
            diastolicBp: data.vitals.diastolicBp,
            heartRate: data.vitals.heartRate,
            temperatureC: data.vitals.temperatureC,
            spo2: data.vitals.spo2,
            heightCm: data.vitals.heightCm,
            weightKg: data.vitals.weightKg,
            bmi: computedBmi,
            recordedById: req.user!.id,
            recordedAt: new Date(),
          },
          create: {
            consultationId: record.id,
            systolicBp: data.vitals.systolicBp,
            diastolicBp: data.vitals.diastolicBp,
            heartRate: data.vitals.heartRate,
            temperatureC: data.vitals.temperatureC,
            spo2: data.vitals.spo2,
            heightCm: data.vitals.heightCm,
            weightKg: data.vitals.weightKg,
            bmi: computedBmi,
            recordedById: req.user!.id,
          },
        });
      }

      if (resolvedDiagnoses.length > 0) {
        await tx.diagnosis.deleteMany({ where: { consultationId: record.id } });
        await tx.diagnosis.createMany({
          data: resolvedDiagnoses.map((d) => ({
            consultationId: record.id,
            ...d,
          })),
        });
      }

      // Ensure appointment reflects in consultation / completed state
      if (shouldFinalize && appointment.status !== 'COMPLETED') {
        await tx.appointment.update({
          where: { id: appointment.id },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
      } else if (appointment.status === 'CHECKED_IN') {
        await tx.appointment.update({
          where: { id: appointment.id },
          data: { status: 'IN_CONSULTATION', summonedAt: new Date() },
        });
      }

      return tx.consultation.findUnique({
        where: { id: record.id },
        include: {
          vitalSigns: true,
          diagnoses: true,
          amendments: {
            orderBy: { createdAt: 'desc' },
            include: { amendedBy: { select: { id: true, fullName: true } } },
          },
          prescriptions: { include: { items: true } },
          patient: true,
          doctor: { select: { id: true, fullName: true, specialization: true } },
        },
      });
    });

    await recordAuditLog({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: shouldFinalize ? 'CONSULTATION_FINALIZED' : 'CONSULTATION_SAVED_DRAFT',
      entityType: 'Consultation',
      entityId: consultation!.id,
      updatedValues: {
        status: consultation!.status,
        diagnosisCount: consultation!.diagnoses.length,
        hasVitals: Boolean(consultation!.vitalSigns),
      },
      ipAddress: req.ip,
    });

    clinicSyncBus.publish({
      topic: 'CONSULTATION_SAVED',
      summary: `${req.user!.fullName} ${shouldFinalize ? 'finalized' : 'saved draft'} consultation for ${consultation!.patient.legalName}.`,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      patientId: consultation!.patientId,
      doctorId: consultation!.doctorId,
      appointmentId: consultation!.appointmentId,
    });

    res.status(201).json({ consultation });
  }
);

consultationsRouter.get(
  '/patient/:patientId',
  authorizeRoles('DOCTOR', 'ADMIN', 'PATIENT'),
  async (req: AuthRequest, res: Response) => {
    const { patientId } = req.params;

    if (req.user!.role === 'PATIENT' && req.user!.patientId !== patientId) {
      res.status(403).json({ error: 'Access denied. Patients can only view their own medical history.' });
      return;
    }

    const consultations = await prisma.consultation.findMany({
      where: { patientId },
      include: {
        appointment: {
          select: {
            id: true,
            appointmentNumber: true,
            appointmentDate: true,
            startTime: true,
            reason: true,
          },
        },
        doctor: { select: { id: true, fullName: true, specialization: true } },
        vitalSigns: true,
        diagnoses: true,
        amendments: {
          orderBy: { createdAt: 'desc' },
          include: { amendedBy: { select: { id: true, fullName: true } } },
        },
        prescriptions: {
          include: { items: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ consultations });
  }
);

consultationsRouter.get(
  '/:id',
  authorizeRoles('DOCTOR', 'ADMIN', 'PATIENT'),
  async (req: AuthRequest, res: Response) => {
    const consultation = await prisma.consultation.findUnique({
      where: { id: req.params.id },
      include: {
        appointment: true,
        patient: true,
        doctor: { select: { id: true, fullName: true, specialization: true } },
        vitalSigns: true,
        diagnoses: true,
        amendments: {
          orderBy: { createdAt: 'desc' },
          include: { amendedBy: { select: { id: true, fullName: true, role: true } } },
        },
        prescriptions: {
          include: { items: true },
        },
      },
    });

    if (!consultation) {
      res.status(404).json({ error: 'Consultation record not found.' });
      return;
    }

    if (req.user!.role === 'PATIENT' && consultation.patientId !== req.user!.patientId) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    res.json({ consultation });
  }
);

consultationsRouter.post(
  '/:id/vitals',
  authorizeRoles('DOCTOR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const parsed = vitalsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid vital signs.' });
      return;
    }

    const consultation = await prisma.consultation.findUnique({ where: { id: req.params.id } });
    if (!consultation) {
      res.status(404).json({ error: 'Consultation not found.' });
      return;
    }
    if (consultation.status === 'FINALIZED') {
      res.status(409).json({
        error: 'Cannot directly modify vitals on a finalized consultation. Use controlled amendments.',
      });
      return;
    }
    if (parsed.data.systolicBp <= parsed.data.diastolicBp) {
      res.status(400).json({ error: 'Systolic BP must exceed diastolic BP.' });
      return;
    }

    const bmi = calculateBmi(parsed.data.weightKg, parsed.data.heightCm);
    const vitals = await prisma.vitalSigns.upsert({
      where: { consultationId: consultation.id },
      update: { ...parsed.data, bmi, recordedById: req.user!.id, recordedAt: new Date() },
      create: { consultationId: consultation.id, ...parsed.data, bmi, recordedById: req.user!.id },
    });

    res.status(201).json({ vitals });
  }
);

consultationsRouter.get(
  '/:id/vitals',
  authorizeRoles('DOCTOR', 'ADMIN', 'PATIENT'),
  async (req: AuthRequest, res: Response) => {
    const consultation = await prisma.consultation.findUnique({
      where: { id: req.params.id },
      include: { vitalSigns: true },
    });
    if (!consultation) {
      res.status(404).json({ error: 'Consultation not found.' });
      return;
    }
    if (req.user!.role === 'PATIENT' && consultation.patientId !== req.user!.patientId) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    res.json({ vitals: consultation.vitalSigns });
  }
);

consultationsRouter.post(
  '/:id/diagnoses',
  authorizeRoles('DOCTOR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const parsed = diagnosisInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid diagnosis.' });
      return;
    }

    const consultation = await prisma.consultation.findUnique({ where: { id: req.params.id } });
    if (!consultation) {
      res.status(404).json({ error: 'Consultation not found.' });
      return;
    }
    if (consultation.status === 'FINALIZED') {
      res.status(409).json({
        error: 'Cannot directly add diagnoses to a finalized consultation without controlled amendment.',
      });
      return;
    }

    const ref = findIcd10ByCode(parsed.data.icd10Code);
    if (!ref) {
      res.status(400).json({
        error: `ICD-10 code '${parsed.data.icd10Code}' is not in the validated reference dataset.`,
      });
      return;
    }

    const diagnosis = await prisma.diagnosis.create({
      data: {
        consultationId: consultation.id,
        icd10Code: ref.code,
        description: ref.description,
        diagnosisType: parsed.data.diagnosisType,
        notes: parsed.data.notes || null,
      },
    });

    res.status(201).json({ diagnosis });
  }
);

consultationsRouter.get(
  '/:id/diagnoses',
  authorizeRoles('DOCTOR', 'ADMIN', 'PATIENT'),
  async (req: AuthRequest, res: Response) => {
    const consultation = await prisma.consultation.findUnique({
      where: { id: req.params.id },
      include: { diagnoses: true },
    });
    if (!consultation) {
      res.status(404).json({ error: 'Consultation not found.' });
      return;
    }
    if (req.user!.role === 'PATIENT' && consultation.patientId !== req.user!.patientId) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    res.json({ diagnoses: consultation.diagnoses });
  }
);

/**
 * Controlled Non-Destructive Clinical Amendment:
 * Preserves the original finalized consultation record untouched,
 * appends an immutable ConsultationAmendment entry, and writes an AuditLog entry
 * inside an atomic SQLite transaction.
 */
consultationsRouter.put(
  '/:id/amend',
  authorizeRoles('DOCTOR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const parsed = amendConsultationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid amendment request.',
      });
      return;
    }

    const consultation = await prisma.consultation.findUnique({
      where: { id: req.params.id },
    });

    if (!consultation) {
      res.status(404).json({ error: 'Consultation record not found.' });
      return;
    }

    if (consultation.status !== 'FINALIZED') {
      res.status(400).json({
        error: 'Only FINALIZED consultations require the controlled amendment workflow. Draft records can be saved directly.',
      });
      return;
    }

    const { fieldChanged, updatedValue, reason } = parsed.data;
    const previousValue = String(consultation[fieldChanged] ?? '');

    if (previousValue === updatedValue) {
      res.status(400).json({ error: 'Updated value matches existing value; no amendment needed.' });
      return;
    }

    // Non-destructive transaction: Original consultation fields are preserved intact;
    // amendment is recorded as a versioned addendum + immutable AuditLog entry.
    const result = await prisma.$transaction(async (tx) => {
      const amendment = await tx.consultationAmendment.create({
        data: {
          consultationId: consultation.id,
          amendedById: req.user!.id,
          reason,
          fieldChanged,
          previousValue,
          updatedValue,
        },
        include: {
          amendedBy: { select: { id: true, fullName: true, role: true } },
        },
      });

      const audit = await tx.auditLog.create({
        data: {
          userId: req.user!.id,
          userRole: req.user!.role,
          action: 'CLINICAL_CONSULTATION_AMENDED',
          entityType: 'Consultation',
          entityId: consultation.id,
          reason,
          previousValues: JSON.stringify({ [fieldChanged]: previousValue }),
          updatedValues: JSON.stringify({ [fieldChanged]: updatedValue }),
          ipAddress: req.ip ?? null,
        },
      });

      const fullConsultation = await tx.consultation.findUnique({
        where: { id: consultation.id },
        include: {
          vitalSigns: true,
          diagnoses: true,
          amendments: {
            orderBy: { createdAt: 'desc' },
            include: { amendedBy: { select: { id: true, fullName: true, role: true } } },
          },
        },
      });

      return { amendment, audit, consultation: fullConsultation };
    });

    clinicSyncBus.publish({
      topic: 'CONSULTATION_AMENDED',
      summary: `${req.user!.fullName} recorded a clinical amendment on consultation ${consultation.id}.`,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      patientId: consultation.patientId,
      doctorId: consultation.doctorId,
      appointmentId: consultation.appointmentId,
    });

    res.status(201).json({
      message:
        'Controlled clinical amendment recorded. Original finalized record has been preserved intact.',
      amendment: result.amendment,
      consultation: result.consultation,
    });
  }
);

consultationsRouter.delete('/:id', (_req, res: Response) => {
  res.status(405).json({
    error:
      'Deleting clinical consultation records is strictly prohibited by CCIS clinical governance policy.',
  });
});
