import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, authorizeRoles, AuthRequest } from '../middleware/auth.middleware';
import { generateMedicineCode } from '../utils/identifiers';
import { smsService } from '../services/sms/sms.service';
import { recordAuditLog } from '../services/audit.service';
import { clinicSyncBus } from '../services/sync-bus.service';

export const pharmacyRouter = Router();

pharmacyRouter.use(authenticate);

const createMedicineSchema = z.object({
  name: z.string().trim().min(2, 'Medicine name is required.'),
  genericName: z.string().trim().optional(),
  strength: z.string().trim().min(1, 'Strength is required.'),
  dosageForm: z.string().trim().min(2, 'Dosage form is required.'),
  description: z.string().trim().optional(),
  availableQuantity: z.number().int().min(0, 'Available quantity cannot be negative.'),
  reorderThreshold: z.number().int().min(0, 'Reorder threshold cannot be negative.'),
  unit: z.string().trim().min(1, 'Unit of measurement is required.'),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
});

const updateMedicineSchema = z.object({
  name: z.string().trim().min(2).optional(),
  genericName: z.string().trim().optional(),
  strength: z.string().trim().min(1).optional(),
  dosageForm: z.string().trim().min(2).optional(),
  description: z.string().trim().optional(),
  availableQuantity: z.number().int().min(0).optional(),
  restockDelta: z.number().int().optional(),
  reorderThreshold: z.number().int().min(0).optional(),
  unit: z.string().trim().min(1).optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  reason: z.string().trim().optional(),
});

const dispenseSchema = z.object({
  prescriptionId: z.string().min(1, 'Prescription ID is required.'),
  notes: z.string().trim().optional(),
  markBackorderIfInsufficient: z.boolean().optional(),
  items: z
    .array(
      z.object({
        prescriptionItemId: z.string().min(1),
        quantityToDispense: z.number().int().min(0),
      })
    )
    .min(1, 'Provide at least one item dispensing instruction.'),
});

pharmacyRouter.get(
  '/queue',
  authorizeRoles('PHARMACIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const status = req.query.status ? String(req.query.status) : undefined;
    const where: Record<string, unknown> = {};
    if (status && status !== 'ALL') {
      where.status = status;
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
            allergies: true,
          },
        },
        doctor: { select: { id: true, fullName: true } },
        fulfilledBy: { select: { id: true, fullName: true } },
        items: {
          include: {
            medicine: true,
          },
        },
        dispensingRecords: {
          orderBy: { dispensedAt: 'desc' },
          include: { pharmacist: { select: { id: true, fullName: true } } },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    res.json({ prescriptions });
  }
);

pharmacyRouter.get(
  '/medicines',
  authorizeRoles('DOCTOR', 'PHARMACIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const q = String(req.query.q || '').trim();
    const medicines = await prisma.medicine.findMany({
      where: q
        ? {
            OR: [
              { name: { contains: q } },
              { genericName: { contains: q } },
              { medicineCode: { contains: q.toUpperCase() } },
            ],
          }
        : undefined,
      orderBy: { name: 'asc' },
    });

    res.json({ medicines });
  }
);

pharmacyRouter.post(
  '/medicines',
  authorizeRoles('PHARMACIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const parsed = createMedicineSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid medicine data.' });
      return;
    }

    const data = parsed.data;
    const medicine = await prisma.$transaction(async (tx) => {
      const medicineCode = await generateMedicineCode(tx as unknown as typeof prisma);
      const created = await tx.medicine.create({
        data: {
          medicineCode,
          name: data.name,
          genericName: data.genericName || null,
          strength: data.strength,
          dosageForm: data.dosageForm,
          description: data.description || null,
          availableQuantity: data.availableQuantity,
          reorderThreshold: data.reorderThreshold,
          unit: data.unit,
          expiryDate: data.expiryDate || null,
        },
      });

      if (data.availableQuantity > 0) {
        await tx.stockMovement.create({
          data: {
            medicineId: created.id,
            performedById: req.user!.id,
            movementType: 'RESTOCK',
            quantityChange: data.availableQuantity,
            previousQuantity: 0,
            newQuantity: data.availableQuantity,
            reason: 'Initial catalogue stock entry',
          },
        });
      }

      return created;
    });

    await recordAuditLog({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'MEDICINE_ADDED',
      entityType: 'Medicine',
      entityId: medicine.id,
      updatedValues: {
        medicineCode: medicine.medicineCode,
        name: medicine.name,
        availableQuantity: medicine.availableQuantity,
      },
      ipAddress: req.ip,
    });

    res.status(201).json({ medicine });
  }
);

pharmacyRouter.put(
  '/medicines/:id',
  authorizeRoles('PHARMACIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const parsed = updateMedicineSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid medicine update.' });
      return;
    }

    const existing = await prisma.medicine.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: 'Medicine not found.' });
      return;
    }

    const data = parsed.data;
    let nextQty = existing.availableQuantity;
    if (typeof data.restockDelta === 'number') {
      nextQty = existing.availableQuantity + data.restockDelta;
    } else if (typeof data.availableQuantity === 'number') {
      nextQty = data.availableQuantity;
    }

    if (nextQty < 0) {
      res.status(400).json({ error: 'Resulting stock quantity cannot be negative.' });
      return;
    }

    const delta = nextQty - existing.availableQuantity;

    const updated = await prisma.$transaction(async (tx) => {
      const med = await tx.medicine.update({
        where: { id: existing.id },
        data: {
          name: data.name ?? existing.name,
          genericName: data.genericName !== undefined ? data.genericName || null : existing.genericName,
          strength: data.strength ?? existing.strength,
          dosageForm: data.dosageForm ?? existing.dosageForm,
          description: data.description !== undefined ? data.description || null : existing.description,
          availableQuantity: nextQty,
          reorderThreshold: data.reorderThreshold ?? existing.reorderThreshold,
          unit: data.unit ?? existing.unit,
          expiryDate: data.expiryDate !== undefined ? data.expiryDate || null : existing.expiryDate,
        },
      });

      if (delta !== 0) {
        await tx.stockMovement.create({
          data: {
            medicineId: med.id,
            performedById: req.user!.id,
            movementType: delta > 0 ? 'RESTOCK' : 'ADJUSTMENT',
            quantityChange: delta,
            previousQuantity: existing.availableQuantity,
            newQuantity: nextQty,
            reason: data.reason || (delta > 0 ? 'Pharmacy stock replenishment' : 'Inventory stock adjustment'),
          },
        });
      }

      return med;
    });

    await recordAuditLog({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'MEDICINE_INVENTORY_UPDATED',
      entityType: 'Medicine',
      entityId: updated.id,
      reason: data.reason,
      previousValues: { availableQuantity: existing.availableQuantity, reorderThreshold: existing.reorderThreshold },
      updatedValues: { availableQuantity: updated.availableQuantity, reorderThreshold: updated.reorderThreshold },
      ipAddress: req.ip,
    });

    res.json({ medicine: updated });
  }
);

pharmacyRouter.post(
  '/dispense',
  authorizeRoles('PHARMACIST', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    const parsed = dispenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid dispensing payload.' });
      return;
    }

    const data = parsed.data;

    try {
      const txResult = await prisma.$transaction(async (tx) => {
        const prescription = await tx.prescription.findUnique({
          where: { id: data.prescriptionId },
          include: {
            patient: true,
            items: { include: { medicine: true } },
          },
        });

        if (!prescription) {
          throw Object.assign(new Error('Prescription not found.'), { statusCode: 404 });
        }

        if (prescription.status === 'FULFILLED') {
          throw Object.assign(new Error('Prescription is already fully fulfilled.'), { statusCode: 409 });
        }

        const itemMap = new Map(prescription.items.map((i) => [i.id, i]));
        let totalDispensedThisRun = 0;
        let hasBackorderShortage = false;

        for (const reqItem of data.items) {
          const rxItem = itemMap.get(reqItem.prescriptionItemId);
          if (!rxItem) {
            throw Object.assign(
              new Error(`Prescription item '${reqItem.prescriptionItemId}' does not belong to this prescription.`),
              { statusCode: 400 }
            );
          }

          const remainingRequired = rxItem.quantityPrescribed - rxItem.quantityDispensed;
          if (reqItem.quantityToDispense > remainingRequired) {
            throw Object.assign(
              new Error(
                `Cannot dispense ${reqItem.quantityToDispense} of ${rxItem.medicineName}; only ${remainingRequired} remaining on prescription.`
              ),
              { statusCode: 400 }
            );
          }

          if (reqItem.quantityToDispense === 0) {
            if (remainingRequired > 0 && rxItem.medicine.availableQuantity < remainingRequired) {
              hasBackorderShortage = true;
            }
            continue;
          }

          const currentMed = await tx.medicine.findUnique({ where: { id: rxItem.medicineId } });
          if (!currentMed) {
            throw Object.assign(new Error('Medicine record missing.'), { statusCode: 404 });
          }

          if (reqItem.quantityToDispense > currentMed.availableQuantity) {
            if (!data.markBackorderIfInsufficient) {
              throw Object.assign(
                new Error(
                  `Insufficient stock for ${currentMed.name}. Requested ${reqItem.quantityToDispense}, available ${currentMed.availableQuantity}.`
                ),
                { statusCode: 409 }
              );
            }
            hasBackorderShortage = true;
            continue;
          }

          const newStock = currentMed.availableQuantity - reqItem.quantityToDispense;

          await tx.medicine.update({
            where: { id: currentMed.id },
            data: { availableQuantity: newStock },
          });

          await tx.prescriptionItem.update({
            where: { id: rxItem.id },
            data: { quantityDispensed: rxItem.quantityDispensed + reqItem.quantityToDispense },
          });

          await tx.dispensingRecord.create({
            data: {
              prescriptionId: prescription.id,
              prescriptionItemId: rxItem.id,
              medicineId: currentMed.id,
              pharmacistId: req.user!.id,
              quantityDispensed: reqItem.quantityToDispense,
              previousStock: currentMed.availableQuantity,
              newStock,
              notes: data.notes || null,
            },
          });

          await tx.stockMovement.create({
            data: {
              medicineId: currentMed.id,
              performedById: req.user!.id,
              movementType: 'DISPENSE',
              quantityChange: -reqItem.quantityToDispense,
              previousQuantity: currentMed.availableQuantity,
              newQuantity: newStock,
              reason: `Dispensed for ${prescription.prescriptionNumber}`,
            },
          });

          totalDispensedThisRun += reqItem.quantityToDispense;
        }

        const refreshedItems = await tx.prescriptionItem.findMany({
          where: { prescriptionId: prescription.id },
          include: { medicine: true },
        });

        const allFulfilled = refreshedItems.every(
          (i) => i.quantityDispensed >= i.quantityPrescribed
        );
        const anyDispensed = refreshedItems.some((i) => i.quantityDispensed > 0);
        const anyShortage =
          hasBackorderShortage ||
          refreshedItems.some(
            (i) =>
              i.quantityPrescribed - i.quantityDispensed > i.medicine.availableQuantity
          );

        let nextStatus = prescription.status;
        if (allFulfilled) {
          nextStatus = 'FULFILLED';
        } else if (data.markBackorderIfInsufficient && anyShortage && !anyDispensed) {
          nextStatus = 'PENDING_BACKORDER';
        } else if (data.markBackorderIfInsufficient && anyShortage && totalDispensedThisRun === 0) {
          nextStatus = 'PENDING_BACKORDER';
        } else if (anyDispensed) {
          nextStatus = 'PARTIALLY_DISPENSED';
        } else if (anyShortage) {
          nextStatus = 'PENDING_BACKORDER';
        }

        const updatedPrescription = await tx.prescription.update({
          where: { id: prescription.id },
          data: {
            status: nextStatus,
            fulfilledAt: nextStatus === 'FULFILLED' ? new Date() : null,
            fulfilledById: nextStatus === 'FULFILLED' ? req.user!.id : prescription.fulfilledById,
          },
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

        return { updatedPrescription, becameFulfilled: nextStatus === 'FULFILLED' };
      });

      await recordAuditLog({
        userId: req.user!.id,
        userRole: req.user!.role,
        action: `PRESCRIPTION_${txResult.updatedPrescription.status}`,
        entityType: 'Prescription',
        entityId: txResult.updatedPrescription.id,
        updatedValues: {
          prescriptionNumber: txResult.updatedPrescription.prescriptionNumber,
          status: txResult.updatedPrescription.status,
        },
        ipAddress: req.ip,
      });

      // Trigger collection SMS notification when prescription is fully dispensed
      let smsNotification = null;
      if (txResult.becameFulfilled) {
        const smsRes = await smsService.sendPrescriptionReady({
          patientId: txResult.updatedPrescription.patientId,
          prescriptionId: txResult.updatedPrescription.id,
          prescriptionNumber: txResult.updatedPrescription.prescriptionNumber,
          phoneNumber: txResult.updatedPrescription.patient.normalizedPhone,
        });
        smsNotification = smsRes.log;
      }

      clinicSyncBus.publish({
        topic: 'PRESCRIPTION_DISPENSED',
        summary: `${req.user!.fullName} updated ${txResult.updatedPrescription.prescriptionNumber} for ${txResult.updatedPrescription.patient.legalName} to ${txResult.updatedPrescription.status}.`,
        actorRole: req.user!.role,
        actorName: req.user!.fullName,
        patientId: txResult.updatedPrescription.patientId,
        doctorId: txResult.updatedPrescription.doctorId,
        prescriptionId: txResult.updatedPrescription.id,
      });

      res.json({
        prescription: txResult.updatedPrescription,
        smsNotification,
      });
    } catch (err: unknown) {
      const status = (err as { statusCode?: number }).statusCode || 500;
      const message = err instanceof Error ? err.message : 'Dispensing transaction failed.';
      res.status(status).json({ error: message });
    }
  }
);

pharmacyRouter.get(
  '/inventory',
  authorizeRoles('PHARMACIST', 'ADMIN'),
  async (_req: AuthRequest, res: Response) => {
    const [medicines, recentMovements, recentDispensings] = await Promise.all([
      prisma.medicine.findMany({ orderBy: { name: 'asc' } }),
      prisma.stockMovement.findMany({
        orderBy: { createdAt: 'desc' },
        take: 40,
        include: {
          medicine: { select: { medicineCode: true, name: true, unit: true } },
          performedBy: { select: { fullName: true, role: true } },
        },
      }),
      prisma.dispensingRecord.findMany({
        orderBy: { dispensedAt: 'desc' },
        take: 40,
        include: {
          medicine: { select: { medicineCode: true, name: true, strength: true } },
          prescription: {
            select: {
              prescriptionNumber: true,
              patient: { select: { patientNumber: true, legalName: true } },
            },
          },
          pharmacist: { select: { fullName: true } },
        },
      }),
    ]);

    res.json({ medicines, recentMovements, recentDispensings });
  }
);

pharmacyRouter.get(
  '/low-stock',
  authorizeRoles('PHARMACIST', 'ADMIN'),
  async (_req: AuthRequest, res: Response) => {
    const all = await prisma.medicine.findMany({ orderBy: { availableQuantity: 'asc' } });
    const lowStock = all.filter((m) => m.availableQuantity <= m.reorderThreshold);

    const in90Days = new Date();
    in90Days.setDate(in90Days.getDate() + 90);
    const cutoffIso = in90Days.toISOString().slice(0, 10);
    const expiringSoon = all.filter((m) => m.expiryDate && m.expiryDate <= cutoffIso);

    res.json({ lowStock, expiringSoon });
  }
);
