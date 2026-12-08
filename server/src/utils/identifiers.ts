import { PrismaClient } from '@prisma/client';

export async function generatePatientNumber(prisma: PrismaClient): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `CCIS-PT-${year}-`;
  const last = await prisma.patient.findFirst({
    where: { patientNumber: { startsWith: prefix } },
    orderBy: { patientNumber: 'desc' },
    select: { patientNumber: true },
  });
  const nextSeq = last ? Number(last.patientNumber.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

export async function generateAppointmentNumber(prisma: PrismaClient): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `CCIS-APT-${year}-`;
  const last = await prisma.appointment.findFirst({
    where: { appointmentNumber: { startsWith: prefix } },
    orderBy: { appointmentNumber: 'desc' },
    select: { appointmentNumber: true },
  });
  const nextSeq = last ? Number(last.appointmentNumber.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

export async function generatePrescriptionNumber(prisma: PrismaClient): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `CCIS-RX-${year}-`;
  const last = await prisma.prescription.findFirst({
    where: { prescriptionNumber: { startsWith: prefix } },
    orderBy: { prescriptionNumber: 'desc' },
    select: { prescriptionNumber: true },
  });
  const nextSeq = last ? Number(last.prescriptionNumber.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

export async function generateMedicineCode(prisma: PrismaClient): Promise<string> {
  const prefix = 'MED-';
  const last = await prisma.medicine.findFirst({
    where: { medicineCode: { startsWith: prefix } },
    orderBy: { medicineCode: 'desc' },
    select: { medicineCode: true },
  });
  const nextSeq = last ? Number(last.medicineCode.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(nextSeq).padStart(3, '0')}`;
}

/**
 * Calculates BMI = weight(kg) / height(m)^2 with physiological bounds validation.
 * Note: Calculated BMI is an anthropometric indicator and not a standalone medical diagnosis.
 */
export function calculateBmi(weightKg: number, heightCm: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(heightCm)) {
    throw new Error('Weight and height must be valid finite numbers.');
  }
  if (heightCm < 40 || heightCm > 250) {
    throw new Error('Height must be between 40 cm and 250 cm.');
  }
  if (weightKg < 2 || weightKg > 300) {
    throw new Error('Weight must be between 2 kg and 300 kg.');
  }
  const heightM = heightCm / 100;
  const bmi = weightKg / (heightM * heightM);
  return Math.round(bmi * 10) / 10;
}
