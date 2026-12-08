import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, authorizeRoles, AuthRequest } from '../middleware/auth.middleware';
import { generatePrescriptionNumber } from '../utils/identifiers';
import { recordAuditLog } from '../services/audit.service';
import { smsService } from '../services/sms/sms.service';
import { clinicSyncBus } from '../services/sync-bus.service';

export const prescriptionsRouter = Router();

prescriptionsRouter.use(authenticate);

const prescriptionItemSchema = z.object({
  medicineId: z.string().min(1, 'Medicine selection is required.'),
  dosage: z.string().trim().min(1, 'Dosage is required.'),
  frequency: z.string().trim().min(1, 'Frequency is required.'),
  duration: z.string().trim().min(1, 'Duration is required.'),
  quantityPrescribed: z.number().int().min(1, 'Quantity prescribed must be at least 1.'),
  instructions: z.string().trim().optional(),
});

const createPrescriptionSchema = z.object({
  consultationId: z.string().min(1, 'Consultation reference is required.'),
  notes: z.string().trim().optional(),
  items: z.array(prescriptionItemSchema).min(1, 'At least one medicine item is required.'),
});

prescriptionsRouter.post(
  '/',
  authorizeRoles('DOCTOR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const parsed = createPrescriptionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid prescription payload.',
        details: parsed.error.issues,
      });
      return;
    }

    const data = parsed.data;
    const consultation = await prisma.consultation.findUnique({
      where: { id: data.consultationId },
    });

    if (!consultation) {
      res.status(404).json({ error: 'Referenced consultation record was not found.' });
      return;
    }

    const medicineIds = [...new Set(data.items.map((i) => i.medicineId))];
    const medicines = await prisma.medicine.findMany({
      where: { id: { in: medicineIds } },
    });
    const medMap = new Map(medicines.map((m) => [m.id, m]));

    for (const item of data.items) {
      if (!medMap.has(item.medicineId)) {
        res.status(404).json({
          error: `Medicine ID '${item.medicineId}' was not found in the pharmacy catalogue.`,
        });
        return;
      }
    }

    const prescription = await prisma.$transaction(async (tx) => {
      const prescriptionNumber = await generatePrescriptionNumber(tx as unknown as typeof prisma);
      return tx.prescription.create({
        data: {
          prescriptionNumber,
          consultationId: consultation.id,
          patientId: consultation.patientId,
          doctorId: req.user!.id,
          notes: data.notes || null,
          status: 'PENDING',
          items: {
            create: data.items.map((item) => {
              const med = medMap.get(item.medicineId)!;
              return {
                medicineId: med.id,
                medicineName: med.name,
                strength: med.strength,
                dosage: item.dosage,
                frequency: item.frequency,
                duration: item.duration,
                quantityPrescribed: item.quantityPrescribed,
                quantityDispensed: 0,
                instructions: item.instructions || null,
              };
            }),
          },
        },
        include: {
          patient: {
            select: {
              id: true,
              patientNumber: true,
              legalName: true,
              campusId: true,
              normalizedPhone: true,
            },
          },
          doctor: { select: { id: true, fullName: true } },
          items: { include: { medicine: true } },
        },
      });
    });

    await recordAuditLog({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'PRESCRIPTION_CREATED',
      entityType: 'Prescription',
      entityId: prescription.id,
      updatedValues: {
        prescriptionNumber: prescription.prescriptionNumber,
        itemCount: prescription.items.length,
      },
      ipAddress: req.ip,
    });

    if (prescription.patient.normalizedPhone) {
      await smsService.sendPrescriptionIssued({
        patientId: prescription.patientId,
        prescriptionId: prescription.id,
        prescriptionNumber: prescription.prescriptionNumber,
        phoneNumber: prescription.patient.normalizedPhone,
        doctorName: req.user!.fullName,
      });
    }

    clinicSyncBus.publish({
      topic: 'PRESCRIPTION_ISSUED',
      summary: `${req.user!.fullName} issued ${prescription.prescriptionNumber} for ${prescription.patient.legalName} — ready in Pharmacy queue.`,
      actorRole: req.user!.role,
      actorName: req.user!.fullName,
      patientId: prescription.patientId,
      doctorId: prescription.doctorId,
      prescriptionId: prescription.id,
    });

    res.status(201).json({ prescription });
  }
);

prescriptionsRouter.get(
  '/',
  authorizeRoles('DOCTOR', 'PHARMACIST', 'ADMIN', 'PATIENT'),
  async (req: AuthRequest, res: Response) => {
    const where: Record<string, unknown> = {};
    if (req.user!.role === 'PATIENT') {
      if (!req.user!.patientId) {
        res.json({ prescriptions: [] });
        return;
      }
      where.patientId = req.user!.patientId;
    }

    const prescriptions = await prisma.prescription.findMany({
      where,
      include: {
        patient: {
          select: {
            id: true,
            patientNumber: true,
            legalName: true,
            campusId: true,
            normalizedPhone: true,
          },
        },
        doctor: { select: { id: true, fullName: true } },
        fulfilledBy: { select: { id: true, fullName: true } },
        items: {
          include: {
            medicine: { select: { id: true, availableQuantity: true, unit: true, medicineCode: true } },
          },
        },
        dispensingRecords: {
          orderBy: { dispensedAt: 'desc' },
          include: { pharmacist: { select: { id: true, fullName: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    res.json({ prescriptions });
  }
);

prescriptionsRouter.get(
  '/patient/:patientId',
  authorizeRoles('DOCTOR', 'PHARMACIST', 'ADMIN', 'PATIENT'),
  async (req: AuthRequest, res: Response) => {
    const { patientId } = req.params;
    if (req.user!.role === 'PATIENT' && req.user!.patientId !== patientId) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const prescriptions = await prisma.prescription.findMany({
      where: { patientId },
      include: {
        doctor: { select: { id: true, fullName: true } },
        fulfilledBy: { select: { id: true, fullName: true } },
        items: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ prescriptions });
  }
);

prescriptionsRouter.get(
  '/:id',
  authorizeRoles('DOCTOR', 'PHARMACIST', 'ADMIN', 'PATIENT'),
  async (req: AuthRequest, res: Response) => {
    const prescription = await prisma.prescription.findUnique({
      where: { id: req.params.id },
      include: {
        patient: true,
        doctor: { select: { id: true, fullName: true } },
        fulfilledBy: { select: { id: true, fullName: true } },
        items: { include: { medicine: true } },
        dispensingRecords: {
          orderBy: { dispensedAt: 'desc' },
          include: { pharmacist: { select: { id: true, fullName: true } } },
        },
      },
    });

    if (!prescription) {
      res.status(404).json({ error: 'Prescription not found.' });
      return;
    }

    if (req.user!.role === 'PATIENT' && prescription.patientId !== req.user!.patientId) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    res.json({ prescription });
  }
);
