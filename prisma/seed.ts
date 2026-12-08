import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import path from 'path';
import fs from 'fs';

const BCRYPT_ROUNDS = 10;

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function getRelativeIsoDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export async function seedDatabase(prisma: PrismaClient): Promise<void> {
  const existingUsers = await prisma.user.count();
  if (existingUsers > 0) {
    return;
  }

  const demoPass = process.env.DEMO_SEED_PASSWORD?.trim() || 'ClinicDemo@2026';
  const passwordHash = await bcrypt.hash(demoPass, BCRYPT_ROUNDS);

  // 1. Seed Users across all 5 RBAC roles
  const admin = await prisma.user.create({
    data: {
      email: 'admin@campusclinic.edu.gh',
      passwordHash,
      role: 'ADMIN',
      fullName: 'Samuel Adjei-Mensah',
      staffId: 'STF-ADM-001',
      department: 'Health Services Administration',
    },
  });

  const receptionist = await prisma.user.create({
    data: {
      email: 'reception@campusclinic.edu.gh',
      passwordHash,
      role: 'RECEPTIONIST',
      fullName: 'Gifty Appiah-Kubi',
      staffId: 'STF-REC-002',
      department: 'Front Desk & Records',
    },
  });

  const doctor1 = await prisma.user.create({
    data: {
      email: 'dr.asante@campusclinic.edu.gh',
      passwordHash,
      role: 'DOCTOR',
      fullName: 'Dr. Yaw Asante',
      staffId: 'STF-DOC-003',
      department: 'Outpatient Clinical Unit',
      specialization: 'General Medicine & Family Health',
    },
  });

  const doctor2 = await prisma.user.create({
    data: {
      email: 'dr.serwaa@campusclinic.edu.gh',
      passwordHash,
      role: 'DOCTOR',
      fullName: 'Dr. Ama Serwaa Bonsu',
      staffId: 'STF-DOC-004',
      department: 'Internal Medicine & Student Health',
      specialization: 'Internal Medicine',
    },
  });

  const pharmacist = await prisma.user.create({
    data: {
      email: 'pharmacy@campusclinic.edu.gh',
      passwordHash,
      role: 'PHARMACIST',
      fullName: 'Pharm. Efua Darko',
      staffId: 'STF-PHM-005',
      department: 'Campus Dispensary & Pharmacy',
    },
  });

  const patientUser1 = await prisma.user.create({
    data: {
      email: 'kwame.mensah@st.campus.edu.gh',
      passwordHash,
      role: 'PATIENT',
      fullName: 'Kwame Mensah',
      department: 'BSc Computer Science',
    },
  });

  const patientUser2 = await prisma.user.create({
    data: {
      email: 'abena.osei@st.campus.edu.gh',
      passwordHash,
      role: 'PATIENT',
      fullName: 'Abena Osei-Tutu',
      department: 'BA Economics',
    },
  });

  // 2. Seed Patients (Students & Staff)
  const patient1 = await prisma.patient.create({
    data: {
      patientNumber: 'CCIS-PT-2026-0001',
      userId: patientUser1.id,
      legalName: 'Kwame Mensah',
      preferredName: 'Kwame',
      dateOfBirth: '2003-04-14',
      gender: 'Male',
      phone: '0241234567',
      normalizedPhone: '+233241234567',
      address: 'Autonomy Hall, Room A-214, Kumasi Campus (Tanoso)',
      campusId: 'USTED-52110401',
      category: 'STUDENT',
      emergencyContactName: 'Kofi Mensah (Father)',
      emergencyContactPhone: '+233244987654',
      bloodGroup: 'O+',
      allergies: 'None known',
    },
  });

  const patient2 = await prisma.patient.create({
    data: {
      patientNumber: 'CCIS-PT-2026-0002',
      userId: patientUser2.id,
      legalName: 'Abena Osei-Tutu',
      preferredName: 'Abena',
      dateOfBirth: '2004-09-22',
      gender: 'Female',
      phone: '0552345678',
      normalizedPhone: '+233552345678',
      address: 'Opoku Ware II Hall, Block B-108, Kumasi Campus (Tanoso)',
      campusId: 'USTED-52110402',
      category: 'STUDENT',
      emergencyContactName: 'Akosua Osei (Mother)',
      emergencyContactPhone: '+233201122334',
      bloodGroup: 'A+',
      allergies: 'Penicillin (mild rash)',
    },
  });

  const patient3 = await prisma.patient.create({
    data: {
      patientNumber: 'CCIS-PT-2026-0003',
      legalName: 'Kojo Boateng',
      preferredName: 'Kojo',
      dateOfBirth: '1984-11-05',
      gender: 'Male',
      phone: '0207654321',
      normalizedPhone: '+233207654321',
      address: 'Senior Staff Quarters, House 14, Tanoso, Kumasi',
      campusId: 'STF-FAC-4412',
      category: 'STAFF',
      emergencyContactName: 'Maame Boateng (Spouse)',
      emergencyContactPhone: '+233245678901',
      bloodGroup: 'B+',
      allergies: 'None known',
    },
  });

  const patient4 = await prisma.patient.create({
    data: {
      patientNumber: 'CCIS-PT-2026-0004',
      legalName: 'Esi Nyarko',
      preferredName: 'Esi',
      dateOfBirth: '2002-01-19',
      gender: 'Female',
      phone: '0278899001',
      normalizedPhone: '+233278899001',
      address: 'Atwima Hall, Room 304, Asante-Mampong Campus',
      campusId: 'USTED-52110403',
      category: 'STUDENT',
      emergencyContactName: 'Yaw Nyarko (Brother)',
      emergencyContactPhone: '+233554433221',
      bloodGroup: 'AB+',
      allergies: 'Sulfonamides',
    },
  });

  // 3. Seed Pharmacy Medicine Catalogue (with realistic Ghanaian campus clinic formulary & low-stock examples)
  const medArtemether = await prisma.medicine.create({
    data: {
      medicineCode: 'MED-001',
      name: 'Artemether-Lumefantrine',
      genericName: 'Artemether 20mg / Lumefantrine 120mg',
      strength: '20/120 mg',
      dosageForm: 'Tablet',
      description: 'First-line antimalarial combination therapy for uncomplicated P. falciparum malaria.',
      availableQuantity: 120,
      reorderThreshold: 30,
      unit: 'tablets',
      expiryDate: '2027-08-31',
    },
  });

  const medParacetamol = await prisma.medicine.create({
    data: {
      medicineCode: 'MED-002',
      name: 'Paracetamol',
      genericName: 'Acetaminophen',
      strength: '500 mg',
      dosageForm: 'Tablet',
      description: 'Analgesic and antipyretic for mild-to-moderate pain and fever management.',
      availableQuantity: 340,
      reorderThreshold: 80,
      unit: 'tablets',
      expiryDate: '2028-02-28',
    },
  });

  const medAmoxicillin = await prisma.medicine.create({
    data: {
      medicineCode: 'MED-003',
      name: 'Amoxicillin',
      genericName: 'Amoxicillin Trihydrate',
      strength: '500 mg',
      dosageForm: 'Capsule',
      description: 'Broad-spectrum beta-lactam antibiotic for bacterial respiratory and ENT infections.',
      availableQuantity: 18,
      reorderThreshold: 40,
      unit: 'capsules',
      expiryDate: '2027-05-15',
    },
  });

  const medOmeprazole = await prisma.medicine.create({
    data: {
      medicineCode: 'MED-004',
      name: 'Omeprazole',
      genericName: 'Omeprazole',
      strength: '20 mg',
      dosageForm: 'Capsule',
      description: 'Proton pump inhibitor for gastritis and gastro-esophageal reflux management.',
      availableQuantity: 95,
      reorderThreshold: 25,
      unit: 'capsules',
      expiryDate: '2027-11-30',
    },
  });

  const medCetirizine = await prisma.medicine.create({
    data: {
      medicineCode: 'MED-005',
      name: 'Cetirizine Hydrochloride',
      genericName: 'Cetirizine',
      strength: '10 mg',
      dosageForm: 'Tablet',
      description: 'Second-generation antihistamine for allergic rhinitis and mild dermatitis.',
      availableQuantity: 14,
      reorderThreshold: 30,
      unit: 'tablets',
      expiryDate: '2027-04-30',
    },
  });

  const medOrs = await prisma.medicine.create({
    data: {
      medicineCode: 'MED-006',
      name: 'Oral Rehydration Salts (ORS)',
      genericName: 'Low-Osmolarity ORS',
      strength: '20.5 g',
      dosageForm: 'Sachet',
      description: 'Electrolyte replacement solution for acute gastroenteritis and dehydration.',
      availableQuantity: 85,
      reorderThreshold: 25,
      unit: 'sachets',
      expiryDate: '2028-01-31',
    },
  });

  const medAmlodipine = await prisma.medicine.create({
    data: {
      medicineCode: 'MED-007',
      name: 'Amlodipine Besylate',
      genericName: 'Amlodipine',
      strength: '5 mg',
      dosageForm: 'Tablet',
      description: 'Calcium channel blocker for essential hypertension maintenance.',
      availableQuantity: 110,
      reorderThreshold: 30,
      unit: 'tablets',
      expiryDate: '2027-12-31',
    },
  });

  const medIbuprofen = await prisma.medicine.create({
    data: {
      medicineCode: 'MED-008',
      name: 'Ibuprofen',
      genericName: 'Ibuprofen',
      strength: '400 mg',
      dosageForm: 'Tablet',
      description: 'NSAID for musculoskeletal pain, sprains, and dysmenorrhea.',
      availableQuantity: 160,
      reorderThreshold: 40,
      unit: 'tablets',
      expiryDate: '2027-09-30',
    },
  });

  // 4. Seed Appointments (Past Completed + Today's Live Queue + Upcoming Booked)
  const today = getTodayIsoDate();
  const yesterday = getRelativeIsoDate(-1);
  const tomorrow = getRelativeIsoDate(1);

  const aptPast = await prisma.appointment.create({
    data: {
      appointmentNumber: 'CCIS-APT-2026-0001',
      patientId: patient1.id,
      doctorId: doctor1.id,
      appointmentDate: yesterday,
      startTime: '09:00',
      endTime: '09:30',
      appointmentType: 'SCHEDULED',
      reason: 'Two-day history of intermittent fever, headache, and body aches.',
      status: 'COMPLETED',
      checkedInAt: new Date(Date.now() - 86400000 - 1800000),
      queuePosition: 1,
      summonedAt: new Date(Date.now() - 86400000 - 1200000),
      completedAt: new Date(Date.now() - 86400000),
    },
  });

  const aptTodayCheckedIn = await prisma.appointment.create({
    data: {
      appointmentNumber: 'CCIS-APT-2026-0002',
      patientId: patient1.id,
      doctorId: doctor1.id,
      appointmentDate: today,
      startTime: '09:30',
      endTime: '10:00',
      appointmentType: 'FOLLOW_UP',
      reason: 'Post-malaria follow-up review and temperature check.',
      status: 'CHECKED_IN',
      checkedInAt: new Date(Date.now() - 25 * 60000),
      queuePosition: 1,
    },
  });

  const aptTodayInConsult = await prisma.appointment.create({
    data: {
      appointmentNumber: 'CCIS-APT-2026-0003',
      patientId: patient3.id,
      doctorId: doctor2.id,
      appointmentDate: today,
      startTime: '10:00',
      endTime: '10:30',
      appointmentType: 'FOLLOW_UP',
      reason: 'Routine blood pressure review and medication refill assessment.',
      status: 'IN_CONSULTATION',
      checkedInAt: new Date(Date.now() - 40 * 60000),
      queuePosition: 2,
      summonedAt: new Date(Date.now() - 10 * 60000),
    },
  });

  const aptTodayBooked = await prisma.appointment.create({
    data: {
      appointmentNumber: 'CCIS-APT-2026-0004',
      patientId: patient2.id,
      doctorId: doctor1.id,
      appointmentDate: today,
      startTime: '10:30',
      endTime: '11:00',
      appointmentType: 'SCHEDULED',
      reason: 'Persistent epigastric burning sensation after meals for 4 days.',
      status: 'BOOKED',
    },
  });

  const aptTodayBooked2 = await prisma.appointment.create({
    data: {
      appointmentNumber: 'CCIS-APT-2026-0005',
      patientId: patient4.id,
      doctorId: doctor1.id,
      appointmentDate: today,
      startTime: '11:00',
      endTime: '11:30',
      appointmentType: 'SCHEDULED',
      reason: 'Sore throat, nasal congestion, and dry cough since Tuesday.',
      status: 'BOOKED',
    },
  });

  const aptTomorrow = await prisma.appointment.create({
    data: {
      appointmentNumber: 'CCIS-APT-2026-0006',
      patientId: patient1.id,
      doctorId: doctor1.id,
      appointmentDate: tomorrow,
      startTime: '10:30',
      endTime: '11:00',
      appointmentType: 'FOLLOW_UP',
      reason: 'Scheduled lab review and recovery clearance.',
      status: 'BOOKED',
    },
  });

  // 5. Seed Completed Clinical Consultation (SOAP + Vitals + BMI + ICD-10 + Prescription)
  const consultPast = await prisma.consultation.create({
    data: {
      appointmentId: aptPast.id,
      patientId: patient1.id,
      doctorId: doctor1.id,
      subjective:
        'Patient presents with a 48-hour history of intermittent fever, chills, frontal headache, and generalized malaise. Appetite reduced. Denies vomiting, rash, or neck stiffness.',
      objective:
        'Alert and oriented. Mildly febrile on arrival. Rapid diagnostic test (RDT) positive for Plasmodium falciparum. Chest clear on auscultation; abdomen soft and non-tender.',
      assessmentSummary: 'Uncomplicated Plasmodium falciparum malaria confirmed by campus clinic RDT.',
      plan: 'Initiate 3-day Artemether-Lumefantrine course with fatty meal/milk for absorption; Paracetamol for fever/headache; encourage oral hydration; return for review in 48 hours or sooner if symptoms worsen.',
      followUpDate: tomorrow,
      followUpNotes: 'Confirm fever clearance and medication adherence.',
      status: 'FINALIZED',
      finalizedAt: new Date(Date.now() - 86400000),
    },
  });

  await prisma.vitalSigns.create({
    data: {
      consultationId: consultPast.id,
      systolicBp: 118,
      diastolicBp: 76,
      heartRate: 88,
      temperatureC: 38.4,
      spo2: 98,
      heightCm: 176,
      weightKg: 71,
      bmi: 22.9,
      recordedById: doctor1.id,
    },
  });

  await prisma.diagnosis.createMany({
    data: [
      {
        consultationId: consultPast.id,
        icd10Code: 'B50.9',
        description: 'Plasmodium falciparum malaria, unspecified',
        diagnosisType: 'PRIMARY',
        notes: 'Confirmed by malaria RDT at clinic point-of-care.',
      },
      {
        consultationId: consultPast.id,
        icd10Code: 'R51',
        description: 'Headache',
        diagnosisType: 'SECONDARY',
        notes: 'Associated with febrile illness.',
      },
    ],
  });

  // Seed Pending Prescription for Pharmacy Queue Demo
  const rx1 = await prisma.prescription.create({
    data: {
      prescriptionNumber: 'CCIS-RX-2026-0001',
      consultationId: consultPast.id,
      patientId: patient1.id,
      doctorId: doctor1.id,
      notes: 'Advise patient to complete full 6-dose Artemether-Lumefantrine regimen.',
      status: 'PENDING',
      items: {
        create: [
          {
            medicineId: medArtemether.id,
            medicineName: medArtemether.name,
            strength: medArtemether.strength,
            dosage: '4 tablets',
            frequency: 'Twice daily (0h, 8h, 24h, 36h, 48h, 60h)',
            duration: '3 days',
            quantityPrescribed: 24,
            quantityDispensed: 0,
            instructions: 'Take with food or milk to improve absorption.',
          },
          {
            medicineId: medParacetamol.id,
            medicineName: medParacetamol.name,
            strength: medParacetamol.strength,
            dosage: '2 tablets (1g)',
            frequency: 'Every 8 hours as needed',
            duration: '3 days',
            quantityPrescribed: 12,
            quantityDispensed: 0,
            instructions: 'Do not exceed 8 tablets in 24 hours.',
          },
        ],
      },
    },
  });

  // 6. Seed Initial Stock Movements, SMS Logs, and Audit Logs
  await prisma.stockMovement.createMany({
    data: [
      {
        medicineId: medArtemether.id,
        performedById: pharmacist.id,
        movementType: 'RESTOCK',
        quantityChange: 120,
        previousQuantity: 0,
        newQuantity: 120,
        reason: 'Opening semester campus pharmacy formulary allocation',
      },
      {
        medicineId: medAmoxicillin.id,
        performedById: pharmacist.id,
        movementType: 'RESTOCK',
        quantityChange: 18,
        previousQuantity: 0,
        newQuantity: 18,
        reason: 'Current remaining dispensary batch (below reorder threshold)',
      },
    ],
  });

  await prisma.sMSLog.createMany({
    data: [
      {
        patientId: patient1.id,
        appointmentId: aptTomorrow.id,
        phoneNumber: '+233241234567',
        messageType: 'APPOINTMENT_BOOKED',
        messageContent: `USTED Health Services: Your appointment ${aptTomorrow.appointmentNumber} with Dr. Yaw Asante is booked for ${tomorrow} at 10:30. Please arrive 10 minutes early.`,
        provider: 'MOCK',
        deliveryStatus: 'SIMULATED',
        providerReference: 'MOCK-SMS-SEED-001',
        deduplicationKey: `SEED-BOOKED-${aptTomorrow.id}`,
        sentAt: new Date(Date.now() - 3600000),
      },
      {
        patientId: patient1.id,
        appointmentId: aptTodayCheckedIn.id,
        phoneNumber: '+233241234567',
        messageType: 'PATIENT_CHECKED_IN',
        messageContent: `USTED Health Services: You are checked in for appointment ${aptTodayCheckedIn.appointmentNumber} (Queue #1) with Dr. Yaw Asante. Please remain in the waiting area.`,
        provider: 'MOCK',
        deliveryStatus: 'SIMULATED',
        providerReference: 'MOCK-SMS-SEED-002',
        deduplicationKey: `SEED-CHECKIN-${aptTodayCheckedIn.id}`,
        sentAt: new Date(Date.now() - 1500000),
      },
    ],
  });

  await prisma.auditLog.createMany({
    data: [
      {
        userId: admin.id,
        userRole: 'ADMIN',
        action: 'SYSTEM_SEED_INITIALIZED',
        entityType: 'System',
        entityId: 'CCIS-INIT',
        reason: 'Initial SQLite demonstration dataset seeded for academic review.',
      },
      {
        userId: receptionist.id,
        userRole: 'RECEPTIONIST',
        action: 'APPOINTMENT_CHECKED_IN',
        entityType: 'Appointment',
        entityId: aptTodayCheckedIn.id,
        updatedValues: JSON.stringify({ status: 'CHECKED_IN', queuePosition: 1 }),
      },
      {
        userId: doctor1.id,
        userRole: 'DOCTOR',
        action: 'CONSULTATION_FINALIZED',
        entityType: 'Consultation',
        entityId: consultPast.id,
        updatedValues: JSON.stringify({ status: 'FINALIZED', prescriptionId: rx1.id }),
      },
    ],
  });

  // Unused references suppression
  void aptTodayInConsult;
  void aptTodayBooked;
  void aptTodayBooked2;
  void medOmeprazole;
  void medCetirizine;
  void medOrs;
  void medAmlodipine;
  void medIbuprofen;
}

// Allow direct execution via `tsx prisma/seed.ts`
const isDirectRun = process.argv[1]?.endsWith('seed.ts');
if (isDirectRun) {
  const dataDir = path.resolve(process.cwd(), 'prisma/data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL = `file:${path.join(dataDir, 'ccis.db')}`;
  }
  const prisma = new PrismaClient();
  seedDatabase(prisma)
    .then(() => {
      console.log('CCIS SQLite database seeded successfully.');
    })
    .catch((err) => {
      console.error('Error seeding database:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
