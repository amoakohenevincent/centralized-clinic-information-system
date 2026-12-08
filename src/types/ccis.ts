export type UserRole = 'PATIENT' | 'RECEPTIONIST' | 'DOCTOR' | 'PHARMACIST' | 'ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  staffId?: string | null;
  department?: string | null;
  specialization?: string | null;
  patientId?: string | null;
  patientNumber?: string | null;
}

export interface PatientRecord {
  id: string;
  patientNumber: string;
  userId?: string | null;
  legalName: string;
  preferredName?: string | null;
  dateOfBirth: string;
  gender: string;
  phone: string;
  normalizedPhone: string;
  address: string;
  campusId: string;
  category: 'STUDENT' | 'STAFF';
  emergencyContactName: string;
  emergencyContactPhone: string;
  bloodGroup?: string | null;
  allergies?: string | null;
  createdAt: string;
  appointments?: AppointmentRecord[];
  consultations?: ConsultationRecord[];
  prescriptions?: PrescriptionRecord[];
}

export interface DoctorSummary {
  id: string;
  fullName: string;
  staffId?: string | null;
  department?: string | null;
  specialization?: string | null;
}

export interface AppointmentRecord {
  id: string;
  appointmentNumber: string;
  patientId: string;
  doctorId: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  appointmentType: 'SCHEDULED' | 'WALK_IN' | 'FOLLOW_UP';
  reason: string;
  status: 'BOOKED' | 'CHECKED_IN' | 'IN_CONSULTATION' | 'COMPLETED' | 'CANCELLED';
  checkedInAt?: string | null;
  queuePosition?: number | null;
  summonedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  createdAt?: string;
  patient?: {
    id: string;
    patientNumber: string;
    legalName: string;
    preferredName?: string | null;
    campusId: string;
    category: string;
    normalizedPhone?: string;
    dateOfBirth?: string;
    gender?: string;
    allergies?: string | null;
    bloodGroup?: string | null;
  };
  doctor?: DoctorSummary;
  consultation?: { id: string; status: string } | null;
}

export interface VitalSignsRecord {
  id: string;
  consultationId: string;
  systolicBp: number;
  diastolicBp: number;
  heartRate: number;
  temperatureC: number;
  spo2: number;
  heightCm: number;
  weightKg: number;
  bmi: number;
  recordedAt: string;
}

export interface DiagnosisRecord {
  id: string;
  consultationId: string;
  icd10Code: string;
  description: string;
  diagnosisType: 'PRIMARY' | 'SECONDARY' | 'DIFFERENTIAL';
  notes?: string | null;
  createdAt: string;
}

export interface ConsultationAmendmentRecord {
  id: string;
  consultationId: string;
  reason: string;
  fieldChanged: string;
  previousValue: string;
  updatedValue: string;
  createdAt: string;
  amendedBy?: { id: string; fullName: string; role?: string };
}

export interface ConsultationRecord {
  id: string;
  appointmentId: string;
  patientId: string;
  doctorId: string;
  subjective: string;
  objective: string;
  assessmentSummary: string;
  plan: string;
  followUpDate?: string | null;
  followUpNotes?: string | null;
  status: 'DRAFT' | 'FINALIZED';
  finalizedAt?: string | null;
  createdAt: string;
  appointment?: AppointmentRecord;
  patient?: PatientRecord;
  doctor?: DoctorSummary;
  vitalSigns?: VitalSignsRecord | null;
  diagnoses: DiagnosisRecord[];
  amendments: ConsultationAmendmentRecord[];
  prescriptions?: PrescriptionRecord[];
}

export interface MedicineRecord {
  id: string;
  medicineCode: string;
  name: string;
  genericName?: string | null;
  strength: string;
  dosageForm: string;
  description?: string | null;
  availableQuantity: number;
  reorderThreshold: number;
  unit: string;
  expiryDate?: string | null;
  updatedAt: string;
}

export interface PrescriptionItemRecord {
  id: string;
  prescriptionId: string;
  medicineId: string;
  medicineName: string;
  strength: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantityPrescribed: number;
  quantityDispensed: number;
  instructions?: string | null;
  medicine?: MedicineRecord;
}

export interface DispensingRecord {
  id: string;
  prescriptionId: string;
  prescriptionItemId: string;
  medicineId: string;
  quantityDispensed: number;
  previousStock: number;
  newStock: number;
  notes?: string | null;
  dispensedAt: string;
  pharmacist?: { id?: string; fullName: string };
  medicine?: { medicineCode: string; name: string; strength: string };
  prescription?: {
    prescriptionNumber: string;
    patient: { patientNumber: string; legalName: string };
  };
}

export interface PrescriptionRecord {
  id: string;
  prescriptionNumber: string;
  consultationId: string;
  patientId: string;
  doctorId: string;
  notes?: string | null;
  status: 'PENDING' | 'PARTIALLY_DISPENSED' | 'FULFILLED' | 'PENDING_BACKORDER';
  fulfilledAt?: string | null;
  createdAt: string;
  patient?: {
    id: string;
    patientNumber: string;
    legalName: string;
    campusId: string;
    normalizedPhone?: string;
    allergies?: string | null;
  };
  doctor?: { id: string; fullName: string };
  fulfilledBy?: { id: string; fullName: string } | null;
  items: PrescriptionItemRecord[];
  dispensingRecords?: DispensingRecord[];
}

export interface SMSLogRecord {
  id: string;
  patientId?: string | null;
  appointmentId?: string | null;
  prescriptionId?: string | null;
  phoneNumber: string;
  messageType: string;
  messageContent: string;
  provider: 'MOCK' | 'TWILIO';
  deliveryStatus: 'PENDING' | 'SENT' | 'FAILED' | 'SIMULATED';
  providerReference?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  sentAt?: string | null;
  patient?: { id: string; patientNumber: string; legalName: string } | null;
}

export interface AuditLogRecord {
  id: string;
  userId?: string | null;
  userRole: string;
  action: string;
  entityType: string;
  entityId: string;
  reason?: string | null;
  previousValues?: string | null;
  updatedValues?: string | null;
  ipAddress?: string | null;
  createdAt: string;
  user?: { id: string; fullName: string; email: string; role: string } | null;
}

export interface Icd10Entry {
  code: string;
  description: string;
  category: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  PATIENT: 'Patient',
  RECEPTIONIST: 'Receptionist',
  DOCTOR: 'Medical Doctor',
  PHARMACIST: 'Pharmacist',
  ADMIN: 'Administrator',
};

export const ROLE_HOME_PATH: Record<UserRole, string> = {
  PATIENT: '/patient',
  RECEPTIONIST: '/reception',
  DOCTOR: '/doctor',
  PHARMACIST: '/pharmacy',
  ADMIN: '/admin',
};

export function formatStatusLabel(status: string): string {
  return status
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
