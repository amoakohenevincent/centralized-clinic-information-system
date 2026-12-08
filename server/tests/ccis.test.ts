import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/config/prisma';
import { seedDatabase } from '../../prisma/seed';
import { normalizeGhanaianPhoneNumber } from '../src/services/sms/phone-number.util';
import { calculateBmi } from '../src/utils/identifiers';

const app = createApp();
const DEMO_PASS = process.env.DEMO_SEED_PASSWORD?.trim() || 'ClinicDemo@2026';

let receptionToken = '';
let doctorToken = '';
let pharmacistToken = '';
let adminToken = '';
let patientToken = '';
let doctorId = '';
let testPatientId = '';
let testAppointmentId = '';
let testConsultationId = '';
let testPrescriptionId = '';

describe('CCIS Centralized Clinic Information System — Automated Verification Suite', () => {
  beforeAll(async () => {
    await seedDatabase(prisma);

    const [rec, doc, pharm, adm, pt] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'reception@campusclinic.edu.gh', password: DEMO_PASS }),
      request(app).post('/api/auth/login').send({ email: 'dr.asante@campusclinic.edu.gh', password: DEMO_PASS }),
      request(app).post('/api/auth/login').send({ email: 'pharmacy@campusclinic.edu.gh', password: DEMO_PASS }),
      request(app).post('/api/auth/login').send({ email: 'admin@campusclinic.edu.gh', password: DEMO_PASS }),
      request(app).post('/api/auth/login').send({ email: 'kwame.mensah@st.campus.edu.gh', password: DEMO_PASS }),
    ]);

    receptionToken = rec.body.token;
    doctorToken = doc.body.token;
    doctorId = doc.body.user.id;
    pharmacistToken = pharm.body.token;
    adminToken = adm.body.token;
    patientToken = pt.body.token;
  });

  afterAll(async () => {
    if (testPatientId) {
      await prisma.sMSLog.deleteMany({ where: { patientId: testPatientId } });
      await prisma.dispensingRecord.deleteMany({
        where: { prescription: { patientId: testPatientId } },
      });
      await prisma.prescriptionItem.deleteMany({
        where: { prescription: { patientId: testPatientId } },
      });
      await prisma.prescription.deleteMany({ where: { patientId: testPatientId } });
      await prisma.consultationAmendment.deleteMany({
        where: { consultation: { patientId: testPatientId } },
      });
      await prisma.diagnosis.deleteMany({
        where: { consultation: { patientId: testPatientId } },
      });
      await prisma.vitalSigns.deleteMany({
        where: { consultation: { patientId: testPatientId } },
      });
      await prisma.consultation.deleteMany({ where: { patientId: testPatientId } });
      await prisma.appointment.deleteMany({ where: { patientId: testPatientId } });
      await prisma.patient.deleteMany({ where: { id: testPatientId } });
    }
  });

  describe('1. Ghanaian Phone Normalization & BMI Utilities', () => {
    it('normalizes local Ghanaian mobile numbers to E.164 (+233)', () => {
      expect(normalizeGhanaianPhoneNumber('0241234567')).toEqual({
        valid: true,
        normalized: '+233241234567',
      });
      expect(normalizeGhanaianPhoneNumber('055 234 5678')).toEqual({
        valid: true,
        normalized: '+233552345678',
      });
    });

    it('preserves already normalized +233 numbers without double-prepending', () => {
      expect(normalizeGhanaianPhoneNumber('+233201122334')).toEqual({
        valid: true,
        normalized: '+233201122334',
      });
    });

    it('rejects malformed or unsupported Ghanaian phone numbers', () => {
      expect(normalizeGhanaianPhoneNumber('12345').valid).toBe(false);
      expect(normalizeGhanaianPhoneNumber('0991234567').valid).toBe(false);
    });

    it('calculates BMI accurately and rejects invalid physiological dimensions', () => {
      expect(calculateBmi(70, 175)).toBe(22.9);
      expect(() => calculateBmi(70, 0)).toThrow();
      expect(() => calculateBmi(-10, 170)).toThrow();
    });
  });

  describe('2. Authentication & Role-Based Access Control (RBAC)', () => {
    it('rejects invalid login credentials with 401', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'dr.asante@campusclinic.edu.gh', password: 'WrongPassword123' });
      expect(res.status).toBe(401);
    });

    it('blocks unauthenticated access to protected clinical endpoints', async () => {
      const res = await request(app).get('/api/queue/today');
      expect(res.status).toBe(401);
    });

    it('prevents receptionists from creating clinical consultations (403)', async () => {
      const res = await request(app)
        .post('/api/consultations')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({ appointmentId: 'any', subjective: 'test', objective: 'test', assessmentSummary: 'test', plan: 'test' });
      expect(res.status).toBe(403);
    });

    it('prevents doctors from modifying pharmacy inventory (403)', async () => {
      const res = await request(app)
        .post('/api/pharmacy/medicines')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          name: 'Unauthorized Drug',
          strength: '10mg',
          dosageForm: 'Tablet',
          availableQuantity: 100,
          reorderThreshold: 10,
          unit: 'tablets',
        });
      expect(res.status).toBe(403);
    });

    it('prevents pharmacists from accessing admin endpoints (403)', async () => {
      const res = await request(app)
        .get('/api/admin/dashboard')
        .set('Authorization', `Bearer ${pharmacistToken}`);
      expect(res.status).toBe(403);
    });
  });

  describe('3. Patient Registration, Duplicate Detection & Appointment Queue Workflow', () => {
    const uniqueSuffix = Date.now().toString().slice(-6);
    const campusId = `USTED-TEST-${uniqueSuffix}`;
    const localPhone = `024${uniqueSuffix}1`;

    it('registers a walk-in patient and rejects invalid phone numbers', async () => {
      const badRes = await request(app)
        .post('/api/patients')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({
          legalName: 'Invalid Phone Patient',
          dateOfBirth: '2003-05-10',
          gender: 'Female',
          phone: '0990000000',
          address: 'Autonomy Hall, Tanoso',
          campusId: `USTED-BAD-${uniqueSuffix}`,
          category: 'STUDENT',
          emergencyContactName: 'Guardian',
          emergencyContactPhone: '0241112223',
        });
      expect(badRes.status).toBe(400);

      const okRes = await request(app)
        .post('/api/patients')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({
          legalName: `Akua Mensah ${uniqueSuffix}`,
          dateOfBirth: '2003-05-10',
          gender: 'Female',
          phone: localPhone,
          address: 'Opoku Ware II Hall, Room A-101, Tanoso Campus',
          campusId,
          category: 'STUDENT',
          emergencyContactName: 'Kofi Mensah',
          emergencyContactPhone: '0201112233',
          confirmNoDuplicate: true,
        });

      expect(okRes.status).toBe(201);
      expect(okRes.body.patient.patientNumber).toMatch(/^CCIS-PT-\d{4}-\d{4}$/);
      expect(okRes.body.patient.normalizedPhone).toBe(`+233${localPhone.slice(1)}`);
      testPatientId = okRes.body.patient.id;
    });

    it('detects duplicate patient records by Campus ID or phone', async () => {
      const dupRes = await request(app)
        .post('/api/patients/check-duplicates')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({ campusId, phone: localPhone });

      expect(dupRes.status).toBe(200);
      expect(dupRes.body.hasPotentialDuplicates).toBe(true);
      expect(dupRes.body.matches.length).toBeGreaterThan(0);
    });

    it('books an appointment, prevents overlapping slot booking, and transitions through queue', async () => {
      const testDate = '2027-02-15';
      await prisma.appointment.deleteMany({
        where: {
          doctorId,
          appointmentDate: testDate,
          startTime: '14:00',
        },
      });

      const bookRes = await request(app)
        .post('/api/appointments')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({
          patientId: testPatientId,
          doctorId,
          appointmentDate: testDate,
          startTime: '14:00',
          endTime: '14:30',
          appointmentType: 'SCHEDULED',
          reason: 'Persistent migraine and mild photophobia.',
        });

      expect(bookRes.status).toBe(201);
      expect(bookRes.body.appointment.status).toBe('BOOKED');
      expect(bookRes.body.smsNotification.deliveryStatus).toBe('SIMULATED');
      testAppointmentId = bookRes.body.appointment.id;

      // Attempt overlapping booking for same doctor & slot -> must fail 409
      const overlapRes = await request(app)
        .post('/api/appointments')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({
          patientId: testPatientId,
          doctorId,
          appointmentDate: testDate,
          startTime: '14:00',
          endTime: '14:30',
          appointmentType: 'SCHEDULED',
          reason: 'Duplicate slot test',
        });
      expect(overlapRes.status).toBe(409);

      // Check-in by receptionist
      const checkInRes = await request(app)
        .patch(`/api/appointments/${testAppointmentId}/check-in`)
        .set('Authorization', `Bearer ${receptionToken}`);
      expect(checkInRes.status).toBe(200);
      expect(checkInRes.body.appointment.status).toBe('CHECKED_IN');
      expect(checkInRes.body.appointment.queuePosition).toBeGreaterThan(0);

      // Summon by doctor
      const summonRes = await request(app)
        .patch(`/api/appointments/${testAppointmentId}/summon`)
        .set('Authorization', `Bearer ${doctorToken}`);
      expect(summonRes.status).toBe(200);
      expect(summonRes.body.appointment.status).toBe('IN_CONSULTATION');
    });
  });

  describe('4. Clinical Consultation, ICD-10 Validation & Controlled Non-Destructive Amendment', () => {
    it('rejects invented ICD-10 codes and persists finalized SOAP + Vitals + BMI', async () => {
      const badIcd = await request(app)
        .post('/api/consultations')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          appointmentId: testAppointmentId,
          subjective: 'Headache for 2 days',
          objective: 'Neurological exam intact',
          assessmentSummary: 'Migraine',
          plan: 'Analgesic and hydration',
          diagnoses: [{ icd10Code: 'FAKE-999', diagnosisType: 'PRIMARY' }],
        });
      expect(badIcd.status).toBe(400);

      const consRes = await request(app)
        .post('/api/consultations')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          appointmentId: testAppointmentId,
          subjective: 'Throbbing unilateral headache for 24 hours with light sensitivity.',
          objective: 'Alert, afebrile, cranial nerves intact.',
          assessmentSummary: 'Uncomplicated migraine episode.',
          plan: 'Prescribe Paracetamol 500mg and advise rest in darkened room.',
          finalize: true,
          vitals: {
            systolicBp: 116,
            diastolicBp: 74,
            heartRate: 72,
            temperatureC: 36.7,
            spo2: 99,
            heightCm: 165,
            weightKg: 60,
          },
          diagnoses: [{ icd10Code: 'G43.9', diagnosisType: 'PRIMARY' }],
        });

      expect(consRes.status).toBe(201);
      expect(consRes.body.consultation.status).toBe('FINALIZED');
      expect(consRes.body.consultation.vitalSigns.bmi).toBe(22);
      testConsultationId = consRes.body.consultation.id;
    });

    it('blocks deletion (405) and records controlled non-destructive amendment with audit log', async () => {
      const delRes = await request(app)
        .delete(`/api/consultations/${testConsultationId}`)
        .set('Authorization', `Bearer ${doctorToken}`);
      expect(delRes.status).toBe(405);

      const amendRes = await request(app)
        .put(`/api/consultations/${testConsultationId}/amend`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          fieldChanged: 'plan',
          updatedValue: 'Prescribe Paracetamol 500mg and schedule neurology follow-up if recurrent.',
          reason: 'Added follow-up guidance after reviewing patient headache diary.',
        });

      expect(amendRes.status).toBe(201);
      // Original finalized text remains preserved untouched on the Consultation record
      expect(amendRes.body.consultation.plan).toContain('darkened room');
      expect(amendRes.body.consultation.amendments.length).toBe(1);
      expect(amendRes.body.amendment.previousValue).toContain('darkened room');
      expect(amendRes.body.amendment.updatedValue).toContain('neurology follow-up');
    });
  });

  describe('5. Electronic Prescription, Partial & Full Dispensing, Stock Depletion & SMS', () => {
    it('creates e-prescription, processes partial then full dispensing, depletes stock, and logs collection SMS', async () => {
      const medsRes = await request(app)
        .get('/api/pharmacy/medicines')
        .set('Authorization', `Bearer ${pharmacistToken}`);
      const paracetamol = medsRes.body.medicines.find((m: { name: string }) => m.name === 'Paracetamol');
      expect(paracetamol).toBeDefined();
      const stockBefore = paracetamol.availableQuantity;

      const rxRes = await request(app)
        .post('/api/prescriptions')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          consultationId: testConsultationId,
          notes: 'Counsel on maximum daily Paracetamol intake.',
          items: [
            {
              medicineId: paracetamol.id,
              dosage: '2 tablets',
              frequency: 'Every 8 hours',
              duration: '2 days',
              quantityPrescribed: 10,
              instructions: 'Take after food',
            },
          ],
        });
      expect(rxRes.status).toBe(201);
      testPrescriptionId = rxRes.body.prescription.id;
      const rxItemId = rxRes.body.prescription.items[0].id;

      // Partial dispensing of 4 tablets
      const partialRes = await request(app)
        .post('/api/pharmacy/dispense')
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({
          prescriptionId: testPrescriptionId,
          items: [{ prescriptionItemId: rxItemId, quantityToDispense: 4 }],
        });
      expect(partialRes.status).toBe(200);
      expect(partialRes.body.prescription.status).toBe('PARTIALLY_DISPENSED');
      expect(partialRes.body.smsNotification).toBeNull();

      // Complete remaining 6 tablets -> Fulfilled + triggers SMS collection notice
      const fullRes = await request(app)
        .post('/api/pharmacy/dispense')
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({
          prescriptionId: testPrescriptionId,
          items: [{ prescriptionItemId: rxItemId, quantityToDispense: 6 }],
        });
      expect(fullRes.status).toBe(200);
      expect(fullRes.body.prescription.status).toBe('FULFILLED');
      expect(fullRes.body.smsNotification.deliveryStatus).toBe('SIMULATED');
      expect(fullRes.body.smsNotification.messageType).toBe('PRESCRIPTION_READY');

      // Verify transactional stock depletion
      const updatedMed = await prisma.medicine.findUnique({ where: { id: paracetamol.id } });
      expect(updatedMed?.availableQuantity).toBe(stockBefore - 10);
    });

    it('prevents duplicate SMS dispatches for the same deduplication key and enforces patient ownership', async () => {
      const dedupKey = `TEST-DEDUP-${Date.now()}`;
      const first = await request(app)
        .post('/api/notifications/sms')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({
          phoneNumber: '0241234567',
          messageType: 'MANUAL_NOTICE',
          messageContent: 'Clinic notice test',
          deduplicationKey: dedupKey,
        });
      expect(first.status).toBe(201);
      expect(first.body.duplicatePrevented).toBe(false);

      const second = await request(app)
        .post('/api/notifications/sms')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({
          phoneNumber: '0241234567',
          messageType: 'MANUAL_NOTICE',
          messageContent: 'Clinic notice test',
          deduplicationKey: dedupKey,
        });
      expect(second.status).toBe(200);
      expect(second.body.duplicatePrevented).toBe(true);

      // Patient cannot read another patient's consultation history
      const otherPatientRes = await request(app)
        .get(`/api/consultations/patient/${testPatientId}`)
        .set('Authorization', `Bearer ${patientToken}`);
      expect(otherPatientRes.status).toBe(403);

      // Admin can inspect system dashboard within 250ms target
      const t0 = performance.now();
      const adminRes = await request(app)
        .get('/api/admin/dashboard')
        .set('Authorization', `Bearer ${adminToken}`);
      const elapsedMs = performance.now() - t0;
      expect(adminRes.status).toBe(200);
      expect(elapsedMs).toBeLessThan(250);
    });
  });
});
