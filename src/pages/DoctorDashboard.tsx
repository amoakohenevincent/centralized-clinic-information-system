import { useEffect, useState, useCallback, useMemo } from 'react';
import { WorkspaceLayout, WorkspaceQuickAction } from '../components/WorkspaceLayout';
import { DashboardSkeleton } from '../components/ShimmerSkeleton';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useClinicSync } from '../hooks/useClinicSync';
import { api, extractApiError } from '../services/api';
import {
  AppointmentRecord,
  ConsultationRecord,
  Icd10Entry,
  MedicineRecord,
  PatientRecord,
  formatDateTime,
  formatStatusLabel,
} from '../types/ccis';

interface DraftDiagnosis {
  icd10Code: string;
  description: string;
  diagnosisType: 'PRIMARY' | 'SECONDARY' | 'DIFFERENTIAL';
  notes: string;
}

interface DraftRxItem {
  medicineId: string;
  medicineName: string;
  strength: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantityPrescribed: number;
  instructions: string;
}

type VitalTone = 'normal' | 'elevated' | 'critical' | 'neutral';

interface VitalAssessment {
  label: string;
  tone: VitalTone;
}

function vitalToneClass(tone: VitalTone): string {
  switch (tone) {
    case 'normal':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'elevated':
      return 'text-amber-700 dark:text-amber-400';
    case 'critical':
      return 'text-[#8c003b] dark:text-rose-400 font-semibold';
    default:
      return 'text-[#191919]/50 dark:text-stone-500';
  }
}

function evaluateBloodPressure(sysStr: string, diaStr: string): VitalAssessment {
  const sys = Number(sysStr);
  const dia = Number(diaStr);
  if (!Number.isFinite(sys) || !Number.isFinite(dia) || sys <= 0 || dia <= 0) {
    return { label: 'Enter BP', tone: 'neutral' };
  }
  if (sys >= 140 || dia >= 90) return { label: 'Stage 2 High', tone: 'critical' };
  if (sys < 90 || dia < 60) return { label: 'Low (Hypotension)', tone: 'critical' };
  if (sys >= 130 || dia >= 80) return { label: 'Stage 1 High', tone: 'elevated' };
  if (sys >= 120 && dia < 80) return { label: 'Elevated', tone: 'elevated' };
  return { label: 'Normal', tone: 'normal' };
}

function evaluateHeartRate(hrStr: string): VitalAssessment {
  const hr = Number(hrStr);
  if (!Number.isFinite(hr) || hr <= 0) return { label: 'Enter HR', tone: 'neutral' };
  if (hr > 100) return { label: 'Tachycardia (>100)', tone: 'critical' };
  if (hr < 60) return { label: 'Bradycardia (<60)', tone: 'elevated' };
  return { label: 'Normal (60–100)', tone: 'normal' };
}

function evaluateTemperature(tempStr: string): VitalAssessment {
  const temp = Number(tempStr);
  if (!Number.isFinite(temp) || temp <= 0) return { label: 'Enter Temp', tone: 'neutral' };
  if (temp < 35.5) return { label: 'Hypothermia', tone: 'critical' };
  if (temp >= 38.0) return { label: 'Fever (≥38.0°C)', tone: 'critical' };
  if (temp >= 37.5) return { label: 'Low-Grade Fever', tone: 'elevated' };
  return { label: 'Normal (35.5–37.4)', tone: 'normal' };
}

function evaluateSpo2(spo2Str: string): VitalAssessment {
  const spo2 = Number(spo2Str);
  if (!Number.isFinite(spo2) || spo2 <= 0) return { label: 'Enter SpO2', tone: 'neutral' };
  if (spo2 < 92) return { label: 'Hypoxia (<92%)', tone: 'critical' };
  if (spo2 < 95) return { label: 'Borderline (92–94%)', tone: 'elevated' };
  return { label: 'Normal (≥95%)', tone: 'normal' };
}

function evaluateBmi(bmi: number | null): VitalAssessment {
  if (bmi === null) return { label: 'Invalid H/W', tone: 'neutral' };
  if (bmi < 18.5) return { label: 'Underweight', tone: 'elevated' };
  if (bmi < 25) return { label: 'Normal', tone: 'normal' };
  if (bmi < 30) return { label: 'Overweight', tone: 'elevated' };
  return { label: 'Obese (≥30)', tone: 'critical' };
}

function clinicalStatusClass(status: string): string {
  switch (status) {
    case 'COMPLETED':
    case 'FINALIZED':
      return 'text-emerald-700 dark:text-emerald-400 font-semibold';
    case 'CHECKED_IN':
    case 'IN_CONSULTATION':
      return 'text-[#8c003b] dark:text-[#ffc712] font-semibold';
    case 'DRAFT':
      return 'text-amber-700 dark:text-amber-400 font-semibold';
    default:
      return 'text-[#191919]/65 dark:text-stone-400 font-medium';
  }
}

const INPUT_CLASS =
  'mt-1 w-full px-3 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none transition-colors disabled:bg-[#f7f6f4] dark:disabled:bg-stone-900/60 disabled:text-[#191919]/60 dark:disabled:text-stone-500';

export function DoctorDashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('queue');
  const [queueDate, setQueueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [queueScope, setQueueScope] = useState<'ALL' | 'MINE'>('ALL');
  const [queue, setQueue] = useState<AppointmentRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [icd10Codes, setIcd10Codes] = useState<Icd10Entry[]>([]);
  const [medicines, setMedicines] = useState<MedicineRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Active Consultation Workspace state
  const [selectedAppointment, setSelectedAppointment] = useState<AppointmentRecord | null>(null);
  const [activeConsultation, setActiveConsultation] = useState<ConsultationRecord | null>(null);
  const [patientHistory, setPatientHistory] = useState<ConsultationRecord[]>([]);

  // Vitals Form
  const [vitals, setVitals] = useState({
    systolicBp: '120',
    diastolicBp: '80',
    heartRate: '76',
    temperatureC: '36.8',
    spo2: '98',
    heightCm: '172',
    weightKg: '68',
  });

  // SOAP Form
  const [soap, setSoap] = useState({
    subjective: '',
    objective: '',
    assessmentSummary: '',
    plan: '',
    followUpDate: '',
    followUpNotes: '',
  });

  // ICD-10 Diagnoses Draft
  const [icdSearch, setIcdSearch] = useState('');
  const [selectedIcdCode, setSelectedIcdCode] = useState('B50.9');
  const [diagType, setDiagType] = useState<'PRIMARY' | 'SECONDARY' | 'DIFFERENTIAL'>('PRIMARY');
  const [diagNotes, setDiagNotes] = useState('');
  const [draftDiagnoses, setDraftDiagnoses] = useState<DraftDiagnosis[]>([]);
  const [savingConsult, setSavingConsult] = useState(false);

  // E-Prescription Authoring
  const [rxMedId, setRxMedId] = useState('');
  const [rxDosage, setRxDosage] = useState('1 tablet');
  const [rxFrequency, setRxFrequency] = useState('Twice daily');
  const [rxDuration, setRxDuration] = useState('5 days');
  const [rxQty, setRxQty] = useState('10');
  const [rxInstructions, setRxInstructions] = useState('Take after meals');
  const [rxNotes, setRxNotes] = useState('');
  const [draftRxItems, setDraftRxItems] = useState<DraftRxItem[]>([]);
  const [savingRx, setSavingRx] = useState(false);

  // History & Controlled Clinical Amendments Tab
  const [historyPatientId, setHistoryPatientId] = useState('');
  const [selectedHistoryRecords, setSelectedHistoryRecords] = useState<ConsultationRecord[]>([]);
  const [amendTarget, setAmendTarget] = useState<ConsultationRecord | null>(null);
  const [amendField, setAmendField] = useState<
    'subjective' | 'objective' | 'assessmentSummary' | 'plan' | 'followUpNotes'
  >('plan');
  const [amendUpdatedValue, setAmendUpdatedValue] = useState('');
  const [amendReason, setAmendReason] = useState('');
  const [amendBusy, setAmendBusy] = useState(false);

  // Direct Clinician -> Student Clinic Notice
  const [patientNoticeText, setPatientNoticeText] = useState('');
  const [sendingPatientNotice, setSendingPatientNotice] = useState(false);

  const loadDoctorData = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const queueEndpoint = queueScope === 'ALL' ? '/queue/today' : `/queue/doctor/${user.id}`;
        const [queueRes, ptRes, icdRes, medRes] = await Promise.all([
          api.get<{ queue: AppointmentRecord[] }>(queueEndpoint, {
            params: { date: queueDate },
          }),
          api.get<{ patients: PatientRecord[] }>('/patients'),
          api.get<{ codes: Icd10Entry[] }>('/consultations/icd10'),
          api.get<{ medicines: MedicineRecord[] }>('/pharmacy/medicines'),
        ]);
        setQueue(queueRes.data.queue);
        setPatients(ptRes.data.patients);
        setIcd10Codes(icdRes.data.codes);
        setMedicines(medRes.data.medicines);
        if (medRes.data.medicines.length > 0 && !rxMedId) {
          setRxMedId(medRes.data.medicines[0].id);
        }
        if (ptRes.data.patients.length > 0 && !historyPatientId) {
          setHistoryPatientId(ptRes.data.patients[0].id);
        }
      } catch (err) {
        if (!silent) setError(extractApiError(err, 'Failed to load clinical queue.'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, queueDate, queueScope, rxMedId, historyPatientId]
  );

  useEffect(() => {
    void loadDoctorData();
  }, [loadDoctorData]);

  useClinicSync({
    currentRole: user?.role,
    onRefresh: () => loadDoctorData(true),
    onEvent: (event) => {
      toast.info(event.summary, 'Live Clinic Update');
    },
  });

  // Load selected patient's historical consultations on History tab
  useEffect(() => {
    if (!historyPatientId) return;
    api
      .get<{ consultations: ConsultationRecord[] }>(`/consultations/patient/${historyPatientId}`)
      .then((res) => setSelectedHistoryRecords(res.data.consultations))
      .catch(() => setSelectedHistoryRecords([]));
  }, [historyPatientId]);

  const computedBmi = useMemo(() => {
    const h = Number(vitals.heightCm);
    const w = Number(vitals.weightKg);
    if (!Number.isFinite(h) || !Number.isFinite(w) || h < 40 || h > 250 || w < 2 || w > 300) {
      return null;
    }
    const hm = h / 100;
    return Math.round((w / (hm * hm)) * 10) / 10;
  }, [vitals.heightCm, vitals.weightKg]);

  const vitalAssessments = useMemo(() => {
    const bp = evaluateBloodPressure(vitals.systolicBp, vitals.diastolicBp);
    const hr = evaluateHeartRate(vitals.heartRate);
    const temp = evaluateTemperature(vitals.temperatureC);
    const spo2 = evaluateSpo2(vitals.spo2);
    const bmi = evaluateBmi(computedBmi);
    const all = [bp, hr, temp, spo2, bmi];
    const flaggedCount = all.filter((v) => v.tone === 'elevated' || v.tone === 'critical').length;
    const criticalCount = all.filter((v) => v.tone === 'critical').length;
    return { bp, hr, temp, spo2, bmi, flaggedCount, criticalCount };
  }, [vitals.systolicBp, vitals.diastolicBp, vitals.heartRate, vitals.temperatureC, vitals.spo2, computedBmi]);

  const filteredIcdCodes = useMemo(() => {
    const q = icdSearch.trim().toLowerCase();
    if (!q) return icd10Codes;
    return icd10Codes.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }, [icd10Codes, icdSearch]);

  const openConsultationWorkspace = async (apt: AppointmentRecord) => {
    setError(null);
    setNotice(null);
    setSelectedAppointment(apt);
    setDraftRxItems([]);
    setRxNotes('');

    try {
      const histRes = await api.get<{ consultations: ConsultationRecord[] }>(
        `/consultations/patient/${apt.patientId}`
      );
      setPatientHistory(histRes.data.consultations);

      if (apt.consultation?.id) {
        const consRes = await api.get<{ consultation: ConsultationRecord }>(
          `/consultations/${apt.consultation.id}`
        );
        const c = consRes.data.consultation;
        setActiveConsultation(c);
        setSoap({
          subjective: c.subjective,
          objective: c.objective,
          assessmentSummary: c.assessmentSummary,
          plan: c.plan,
          followUpDate: c.followUpDate || '',
          followUpNotes: c.followUpNotes || '',
        });
        if (c.vitalSigns) {
          setVitals({
            systolicBp: String(c.vitalSigns.systolicBp),
            diastolicBp: String(c.vitalSigns.diastolicBp),
            heartRate: String(c.vitalSigns.heartRate),
            temperatureC: String(c.vitalSigns.temperatureC),
            spo2: String(c.vitalSigns.spo2),
            heightCm: String(c.vitalSigns.heightCm),
            weightKg: String(c.vitalSigns.weightKg),
          });
        }
        setDraftDiagnoses(
          c.diagnoses.map((d) => ({
            icd10Code: d.icd10Code,
            description: d.description,
            diagnosisType: d.diagnosisType,
            notes: d.notes || '',
          }))
        );
      } else {
        setActiveConsultation(null);
        setSoap({
          subjective: apt.reason || '',
          objective: '',
          assessmentSummary: '',
          plan: '',
          followUpDate: '',
          followUpNotes: '',
        });
        setDraftDiagnoses([]);
      }
      setActiveTab('workspace');
    } catch (err) {
      setError(extractApiError(err, 'Unable to open consultation workspace.'));
    }
  };

  const handleSummonPatient = async (apt: AppointmentRecord) => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.patch<{ appointment: AppointmentRecord }>(
        `/appointments/${apt.id}/summon`
      );
      const msg = `Summoned ${apt.patient?.legalName} into consultation.`;
      setNotice(msg);
      toast.success(msg);
      await loadDoctorData(true);
      await openConsultationWorkspace(res.data.appointment);
    } catch (err) {
      const msg = extractApiError(err, 'Unable to summon patient.');
      setError(msg);
      toast.error(msg);
    }
  };

  const handleSendPatientNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAppointment || !patientNoticeText.trim()) return;
    const matchedPatient = patients.find((p) => p.id === selectedAppointment.patientId);
    const targetPhone =
      selectedAppointment.patient?.normalizedPhone ||
      matchedPatient?.normalizedPhone ||
      matchedPatient?.phone ||
      '';
    if (!targetPhone) {
      toast.error('Patient phone number is not available on file.');
      return;
    }
    setSendingPatientNotice(true);
    setError(null);
    setNotice(null);
    try {
      await api.post('/notifications/sms', {
        patientId: selectedAppointment.patientId,
        phoneNumber: targetPhone,
        messageType: 'MANUAL_NOTICE',
        messageContent: patientNoticeText.trim(),
      });
      const msg = `Clinic notice sent to ${selectedAppointment.patient?.legalName} and synced to their student portal.`;
      setNotice(msg);
      toast.success(msg, 'Notice delivered');
      setPatientNoticeText('');
    } catch (err) {
      const msg = extractApiError(err, 'Unable to send clinic notice.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSendingPatientNotice(false);
    }
  };

  const handleAddDiagnosis = () => {
    const entry = icd10Codes.find((c) => c.code === selectedIcdCode);
    if (!entry) return;
    if (draftDiagnoses.some((d) => d.icd10Code === entry.code && d.diagnosisType === diagType)) {
      return;
    }
    setDraftDiagnoses((prev) => [
      ...prev,
      {
        icd10Code: entry.code,
        description: entry.description,
        diagnosisType: diagType,
        notes: diagNotes.trim(),
      },
    ]);
    setDiagNotes('');
  };

  const handleSaveConsultation = async (finalize: boolean) => {
    if (!selectedAppointment) return;
    setSavingConsult(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ consultation: ConsultationRecord }>('/consultations', {
        appointmentId: selectedAppointment.id,
        subjective: soap.subjective,
        objective: soap.objective,
        assessmentSummary: soap.assessmentSummary,
        plan: soap.plan,
        followUpDate: soap.followUpDate || '',
        followUpNotes: soap.followUpNotes || '',
        finalize,
        vitals: {
          systolicBp: Number(vitals.systolicBp),
          diastolicBp: Number(vitals.diastolicBp),
          heartRate: Number(vitals.heartRate),
          temperatureC: Number(vitals.temperatureC),
          spo2: Number(vitals.spo2),
          heightCm: Number(vitals.heightCm),
          weightKg: Number(vitals.weightKg),
        },
        diagnoses: draftDiagnoses.map((d) => ({
          icd10Code: d.icd10Code,
          diagnosisType: d.diagnosisType,
          notes: d.notes || undefined,
        })),
      });
      setActiveConsultation(res.data.consultation);
      const msg = finalize
        ? 'Consultation finalized and locked. Appointment marked Completed.'
        : 'Consultation draft saved with vital signs and ICD-10 diagnoses.';
      setNotice(
        finalize
          ? 'Consultation finalized and locked. Appointment marked Completed. You may now issue an e-prescription below or record audited amendments if needed.'
          : msg
      );
      toast.success(msg);
      await loadDoctorData(true);
    } catch (err) {
      const msg = extractApiError(err, 'Unable to save consultation record.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingConsult(false);
    }
  };

  const handleAddRxItem = () => {
    const med = medicines.find((m) => m.id === rxMedId);
    const qty = Number(rxQty);
    if (!med || !Number.isInteger(qty) || qty < 1) return;
    setDraftRxItems((prev) => [
      ...prev,
      {
        medicineId: med.id,
        medicineName: med.name,
        strength: med.strength,
        dosage: rxDosage,
        frequency: rxFrequency,
        duration: rxDuration,
        quantityPrescribed: qty,
        instructions: rxInstructions,
      },
    ]);
  };

  const handleSubmitPrescription = async () => {
    if (!activeConsultation) {
      const msg = 'Save the clinical consultation first before authoring a prescription.';
      setError(msg);
      toast.error(msg);
      return;
    }
    if (draftRxItems.length === 0) {
      const msg = 'Add at least one medicine item to the prescription.';
      setError(msg);
      toast.error(msg);
      return;
    }
    setSavingRx(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ prescription: { prescriptionNumber: string } }>(
        '/prescriptions',
        {
          consultationId: activeConsultation.id,
          notes: rxNotes,
          items: draftRxItems.map((i) => ({
            medicineId: i.medicineId,
            dosage: i.dosage,
            frequency: i.frequency,
            duration: i.duration,
            quantityPrescribed: i.quantityPrescribed,
            instructions: i.instructions,
          })),
        }
      );
      setDraftRxItems([]);
      setRxNotes('');
      const msg = `Electronic prescription ${res.data.prescription.prescriptionNumber} submitted directly to the Campus Pharmacy dispensing queue.`;
      setNotice(msg);
      toast.success(msg);
      const refreshed = await api.get<{ consultation: ConsultationRecord }>(
        `/consultations/${activeConsultation.id}`
      );
      setActiveConsultation(refreshed.data.consultation);
    } catch (err) {
      const msg = extractApiError(err, 'Failed to submit electronic prescription.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingRx(false);
    }
  };

  const handleSubmitAmendment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendTarget) return;
    setAmendBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.put(`/consultations/${amendTarget.id}/amend`, {
        fieldChanged: amendField,
        updatedValue: amendUpdatedValue,
        reason: amendReason,
      });
      const msg =
        'Controlled clinical amendment saved. Original finalized record remains preserved intact with full audit history.';
      setNotice(msg);
      toast.success('Controlled clinical amendment saved.');
      setAmendTarget(null);
      setAmendUpdatedValue('');
      setAmendReason('');
      if (historyPatientId) {
        const res = await api.get<{ consultations: ConsultationRecord[] }>(
          `/consultations/patient/${historyPatientId}`
        );
        setSelectedHistoryRecords(res.data.consultations);
      }
    } catch (err) {
      const msg = extractApiError(err, 'Failed to record clinical amendment.');
      setError(msg);
      toast.error(msg);
    } finally {
      setAmendBusy(false);
    }
  };

  const waitingCount = queue.filter((q) => q.status === 'CHECKED_IN').length;

  const quickActions: WorkspaceQuickAction[] = [
    {
      id: 'refresh-clinical-queue',
      label: 'Refresh clinical consultation queue',
      hint: 'Sync',
      onSelect: () => {
        void loadDoctorData(true);
        toast.info('Clinical queue refreshed.');
      },
    },
    {
      id: 'jump-workspace',
      label: 'Open active consultation workspace',
      hint: 'SOAP & Vitals',
      onSelect: () => setActiveTab('workspace'),
    },
    {
      id: 'jump-amendments',
      label: 'Review patient records & clinical amendments',
      hint: 'Audit Trail',
      onSelect: () => setActiveTab('history'),
    },
  ];

  return (
    <WorkspaceLayout
      workspaceTitle="Clinical Consultation"
      activeTab={activeTab}
      onSelectTab={(id) => {
        setActiveTab(id);
        setError(null);
      }}
      navItems={[
        { id: 'queue', label: 'Clinical Queue', count: waitingCount },
        { id: 'workspace', label: 'Consultation Workspace' },
        { id: 'history', label: 'Records & Amendments' },
      ]}
      quickActions={quickActions}
      topAction={
        <button
          type="button"
          onClick={() => {
            void loadDoctorData(true);
            toast.info('Clinical queue refreshed.');
          }}
          className="px-4 py-2 rounded-md text-xs font-semibold text-[#191919] dark:text-stone-100 bg-white dark:bg-stone-900 border border-[#191919]/20 dark:border-stone-700 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors whitespace-nowrap"
        >
          Refresh Queue
        </button>
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-6 p-4 rounded-lg border border-[#8c003b]/30 dark:border-rose-500/40 bg-[#8c003b]/[0.05] dark:bg-rose-950/30 text-sm text-[#8c003b] dark:text-rose-300 font-medium"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="mb-6 p-4 rounded-lg border border-emerald-700/25 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-950/30 text-sm text-emerald-900 dark:text-emerald-200"
        >
          {notice}
        </div>
      )}

      {loading ? (
        <DashboardSkeleton kpiCount={3} rows={5} />
      ) : (
        <>
          {activeTab === 'queue' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                    Clinician Consultation Queue
                  </h1>
                  <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                    {queueScope === 'ALL'
                      ? 'Shared live clinic queue synchronized with Reception & Triage. Summon any checked-in patient to begin consultation.'
                      : `Patients assigned specifically to ${user?.fullName}. Switch to All Clinic Queue to view every checked-in patient.`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-md border border-[#191919]/15 dark:border-stone-700 bg-white dark:bg-stone-950 p-0.5 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setQueueScope('ALL')}
                      className={`px-3 py-1.5 rounded transition-colors ${
                        queueScope === 'ALL'
                          ? 'bg-[#8c003b] text-white'
                          : 'text-[#191919]/70 dark:text-stone-300 hover:text-[#191919] dark:hover:text-white'
                      }`}
                    >
                      All Clinic Queue
                    </button>
                    <button
                      type="button"
                      onClick={() => setQueueScope('MINE')}
                      className={`px-3 py-1.5 rounded transition-colors ${
                        queueScope === 'MINE'
                          ? 'bg-[#8c003b] text-white'
                          : 'text-[#191919]/70 dark:text-stone-300 hover:text-[#191919] dark:hover:text-white'
                      }`}
                    >
                      Assigned to Me
                    </button>
                  </div>
                  <input
                    type="date"
                    value={queueDate}
                    onChange={(e) => setQueueDate(e.target.value)}
                    className="w-full sm:w-auto px-3.5 py-2 sm:py-1.5 text-sm font-mono rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                  />
                </div>
              </div>

              <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                        <th className="py-3 px-5 font-semibold">Queue #</th>
                        <th className="py-3 px-4 font-semibold">Patient</th>
                        <th className="py-3 px-4 font-semibold">Slot</th>
                        <th className="py-3 px-4 font-semibold">Chief Reason</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                        <th className="py-3 px-5 font-semibold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                      {queue.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 px-4 text-center text-[#191919]/55 dark:text-stone-400">
                            No patients assigned on {queueDate}.
                          </td>
                        </tr>
                      ) : (
                        queue.map((apt) => (
                          <tr key={apt.id} className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors">
                            <td className="py-3.5 px-5 font-mono font-semibold tabular-nums text-[#191919] dark:text-stone-100">
                              {apt.queuePosition ? `#${apt.queuePosition}` : '—'}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-[#191919] dark:text-stone-100">{apt.patient?.legalName}</p>
                              <p className="text-xs font-mono text-[#191919]/55 dark:text-stone-400">
                                {apt.patient?.patientNumber} · {apt.doctor?.fullName || 'Assigned Doctor'} · Allergies:{' '}
                                {apt.patient?.allergies || 'None'}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs whitespace-nowrap text-[#191919]/80 dark:text-stone-300">
                              {apt.startTime}–{apt.endTime}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-[#191919]/75 dark:text-stone-300 max-w-xs">
                              {apt.reason}
                            </td>
                            <td className={`py-3.5 px-4 text-xs whitespace-nowrap ${clinicalStatusClass(apt.status)}`}>
                              {formatStatusLabel(apt.status)}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              {apt.status === 'CHECKED_IN' && (
                                <button
                                  type="button"
                                  onClick={() => void handleSummonPatient(apt)}
                                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors shadow-xs"
                                >
                                  Summon Patient
                                </button>
                              )}
                              {['IN_CONSULTATION', 'COMPLETED'].includes(apt.status) && (
                                <button
                                  type="button"
                                  onClick={() => void openConsultationWorkspace(apt)}
                                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold border border-[#191919]/25 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors"
                                >
                                  Open Workspace
                                </button>
                              )}
                              {apt.status === 'BOOKED' && (
                                <span className="text-xs text-[#191919]/45 dark:text-stone-500">Awaiting Check-In</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'workspace' && (
            <div className="space-y-6">
              {!selectedAppointment ? (
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-8 text-center space-y-3">
                  <p className="font-display text-lg font-semibold text-[#191919] dark:text-stone-100">
                    No Active Consultation Selected
                  </p>
                  <p className="text-sm text-[#191919]/65 dark:text-stone-400">
                    Select or summon a patient from the Clinical Queue to open their consultation
                    workspace.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('queue')}
                    className="px-5 py-2.5 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors shadow-xs"
                  >
                    Go to Clinical Queue
                  </button>
                </div>
              ) : (
                <>
                  {/* Patient Clinical Banner */}
                  <div className="rounded-xl bg-gradient-to-r from-[#8c003b] via-[#7a0033] to-[#630029] text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4 shadow-sm">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-[#ffc712] break-words">
                        {selectedAppointment.appointmentNumber} ·{' '}
                        {selectedAppointment.patient?.patientNumber} · Campus ID:{' '}
                        {selectedAppointment.patient?.campusId}
                      </p>
                      <h1 className="mt-1 font-display text-xl sm:text-2xl font-semibold text-white">
                        {selectedAppointment.patient?.legalName}
                      </h1>
                      <p className="mt-1.5 text-xs text-white/80 leading-relaxed">
                        DOB: {selectedAppointment.patient?.dateOfBirth || '—'} · Gender:{' '}
                        {selectedAppointment.patient?.gender || '—'} · Blood Group:{' '}
                        {selectedAppointment.patient?.bloodGroup || 'Not recorded'} · Allergies:{' '}
                        <span className="font-semibold text-[#ffc712]">
                          {selectedAppointment.patient?.allergies || 'None known'}
                        </span>
                      </p>
                    </div>
                    <div className="text-left sm:text-right text-xs font-mono shrink-0 bg-black/15 rounded-lg px-3.5 py-2.5 border border-white/10">
                      <p className="text-white/70">Record Status</p>
                      <p className="mt-0.5 text-sm font-semibold text-[#ffc712]">
                        {activeConsultation
                          ? formatStatusLabel(activeConsultation.status)
                          : 'New Encounter'}
                      </p>
                    </div>
                  </div>

                  {/* Vital Signs & Real-Time Clinical Range Indicators */}
                  <section className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-3 border-b border-[#191919]/8 dark:border-stone-800">
                      <div>
                        <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                          1. Vital Signs & Real-Time Clinical Range Indicators
                        </h2>
                        <p
                          className={`mt-0.5 text-xs font-medium ${
                            vitalAssessments.criticalCount > 0
                              ? 'text-[#8c003b] dark:text-rose-400'
                              : vitalAssessments.flaggedCount > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {vitalAssessments.criticalCount > 0
                            ? `${vitalAssessments.criticalCount} critical and ${vitalAssessments.flaggedCount - vitalAssessments.criticalCount} elevated reading(s) flagged for review`
                            : vitalAssessments.flaggedCount > 0
                            ? `${vitalAssessments.flaggedCount} vital sign reading(s) outside optimal range`
                            : 'All entered vital signs within normal adult clinical reference range'}
                        </p>
                      </div>
                      <p className="text-xs font-mono font-medium text-[#191919] dark:text-stone-200 tabular-nums">
                        BMI:{' '}
                        {computedBmi !== null ? `${computedBmi} kg/m²` : 'Invalid H/W'} ·{' '}
                        <span className={vitalToneClass(vitalAssessments.bmi.tone)}>
                          {vitalAssessments.bmi.label}
                        </span>
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7 gap-3 items-start">
                      <div>
                        <label htmlFor="v-sys" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Systolic BP (mmHg)
                        </label>
                        <input
                          id="v-sys"
                          type="number"
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={vitals.systolicBp}
                          onChange={(e) => setVitals({ ...vitals, systolicBp: e.target.value })}
                          className={`${INPUT_CLASS} font-mono tabular-nums`}
                        />
                        <p className={`mt-1 text-[11px] font-medium ${vitalToneClass(vitalAssessments.bp.tone)}`}>
                          BP: {vitalAssessments.bp.label}
                        </p>
                      </div>
                      <div>
                        <label htmlFor="v-dia" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Diastolic BP (mmHg)
                        </label>
                        <input
                          id="v-dia"
                          type="number"
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={vitals.diastolicBp}
                          onChange={(e) => setVitals({ ...vitals, diastolicBp: e.target.value })}
                          className={`${INPUT_CLASS} font-mono tabular-nums`}
                        />
                        <p className="mt-1 text-[11px] font-mono tabular-nums text-[#191919]/50 dark:text-stone-500">
                          Ref: &lt;120/80
                        </p>
                      </div>
                      <div>
                        <label htmlFor="v-hr" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Heart Rate (bpm)
                        </label>
                        <input
                          id="v-hr"
                          type="number"
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={vitals.heartRate}
                          onChange={(e) => setVitals({ ...vitals, heartRate: e.target.value })}
                          className={`${INPUT_CLASS} font-mono tabular-nums`}
                        />
                        <p className={`mt-1 text-[11px] font-medium ${vitalToneClass(vitalAssessments.hr.tone)}`}>
                          {vitalAssessments.hr.label}
                        </p>
                      </div>
                      <div>
                        <label htmlFor="v-temp" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Temp (°C)
                        </label>
                        <input
                          id="v-temp"
                          type="number"
                          step="0.1"
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={vitals.temperatureC}
                          onChange={(e) => setVitals({ ...vitals, temperatureC: e.target.value })}
                          className={`${INPUT_CLASS} font-mono tabular-nums`}
                        />
                        <p className={`mt-1 text-[11px] font-medium ${vitalToneClass(vitalAssessments.temp.tone)}`}>
                          {vitalAssessments.temp.label}
                        </p>
                      </div>
                      <div>
                        <label htmlFor="v-spo2" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          SpO2 (%)
                        </label>
                        <input
                          id="v-spo2"
                          type="number"
                          step="0.1"
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={vitals.spo2}
                          onChange={(e) => setVitals({ ...vitals, spo2: e.target.value })}
                          className={`${INPUT_CLASS} font-mono tabular-nums`}
                        />
                        <p className={`mt-1 text-[11px] font-medium ${vitalToneClass(vitalAssessments.spo2.tone)}`}>
                          {vitalAssessments.spo2.label}
                        </p>
                      </div>
                      <div>
                        <label htmlFor="v-ht" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Height (cm)
                        </label>
                        <input
                          id="v-ht"
                          type="number"
                          step="0.1"
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={vitals.heightCm}
                          onChange={(e) => setVitals({ ...vitals, heightCm: e.target.value })}
                          className={`${INPUT_CLASS} font-mono tabular-nums`}
                        />
                        <p className="mt-1 text-[11px] text-[#191919]/50 dark:text-stone-500">
                          Anthropometric
                        </p>
                      </div>
                      <div>
                        <label htmlFor="v-wt" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Weight (kg)
                        </label>
                        <input
                          id="v-wt"
                          type="number"
                          step="0.1"
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={vitals.weightKg}
                          onChange={(e) => setVitals({ ...vitals, weightKg: e.target.value })}
                          className={`${INPUT_CLASS} font-mono tabular-nums`}
                        />
                        <p className={`mt-1 text-[11px] font-medium ${vitalToneClass(vitalAssessments.bmi.tone)}`}>
                          {computedBmi !== null ? `BMI ${computedBmi}` : '—'}
                        </p>
                      </div>
                    </div>
                  </section>

                  {/* SOAP Clinical Notes & ICD-10 Diagnoses */}
                  <section className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-5">
                    <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100 pb-3 border-b border-[#191919]/8 dark:border-stone-800">
                      2. Structured SOAP Documentation & Validated ICD-10 Diagnoses
                    </h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="soap-s" className="block text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                          S — Subjective (Chief Complaints & History) *
                        </label>
                        <textarea
                          id="soap-s"
                          rows={3}
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={soap.subjective}
                          onChange={(e) => setSoap({ ...soap, subjective: e.target.value })}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="soap-o" className="block text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                          O — Objective (Physical Examination & Observations) *
                        </label>
                        <textarea
                          id="soap-o"
                          rows={3}
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={soap.objective}
                          onChange={(e) => setSoap({ ...soap, objective: e.target.value })}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="soap-a" className="block text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                          A — Assessment Summary *
                        </label>
                        <textarea
                          id="soap-a"
                          rows={3}
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={soap.assessmentSummary}
                          onChange={(e) => setSoap({ ...soap, assessmentSummary: e.target.value })}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="soap-p" className="block text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                          P — Plan & Follow-Up Recommendations *
                        </label>
                        <textarea
                          id="soap-p"
                          rows={3}
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={soap.plan}
                          onChange={(e) => setSoap({ ...soap, plan: e.target.value })}
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="soap-fdate" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Recommended Follow-Up Date
                        </label>
                        <input
                          id="soap-fdate"
                          type="date"
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={soap.followUpDate}
                          onChange={(e) => setSoap({ ...soap, followUpDate: e.target.value })}
                          className={`${INPUT_CLASS} font-mono`}
                        />
                      </div>
                      <div>
                        <label htmlFor="soap-fnotes" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Follow-Up Instructions
                        </label>
                        <input
                          id="soap-fnotes"
                          type="text"
                          disabled={activeConsultation?.status === 'FINALIZED'}
                          value={soap.followUpNotes}
                          onChange={(e) => setSoap({ ...soap, followUpNotes: e.target.value })}
                          placeholder="e.g., Return if fever persists beyond 48 hours"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>

                    {/* ICD-10 Selector */}
                    {activeConsultation?.status !== 'FINALIZED' && (
                      <div className="pt-4 border-t border-[#191919]/10 dark:border-stone-800 space-y-3">
                        <p className="text-xs font-semibold text-[#191919] dark:text-stone-100">
                          Add Diagnosis from Validated WHO ICD-10 Campus Dataset
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3">
                          <input
                            type="search"
                            value={icdSearch}
                            onChange={(e) => setIcdSearch(e.target.value)}
                            placeholder="Filter ICD-10 code or condition..."
                            className="xl:col-span-3 px-3 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                          />
                          <select
                            value={selectedIcdCode}
                            onChange={(e) => setSelectedIcdCode(e.target.value)}
                            className="xl:col-span-5 px-3 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                          >
                            {filteredIcdCodes.map((entry) => (
                              <option key={entry.code} value={entry.code}>
                                {entry.code} — {entry.description}
                              </option>
                            ))}
                          </select>
                          <select
                            value={diagType}
                            onChange={(e) =>
                              setDiagType(
                                e.target.value as 'PRIMARY' | 'SECONDARY' | 'DIFFERENTIAL'
                              )
                            }
                            className="xl:col-span-2 px-3 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                          >
                            <option value="PRIMARY">Primary</option>
                            <option value="SECONDARY">Secondary</option>
                            <option value="DIFFERENTIAL">Differential</option>
                          </select>
                          <button
                            type="button"
                            onClick={handleAddDiagnosis}
                            className="xl:col-span-2 px-3 py-2.5 sm:py-2 rounded-md text-xs font-semibold text-white bg-[#191919] dark:bg-stone-700 hover:bg-[#8c003b] dark:hover:bg-[#8c003b] transition-colors whitespace-nowrap"
                          >
                            Add Code
                          </button>
                        </div>
                        <input
                          type="text"
                          value={diagNotes}
                          onChange={(e) => setDiagNotes(e.target.value)}
                          placeholder="Optional diagnosis note..."
                          className="w-full px-3 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                        />
                      </div>
                    )}

                    {draftDiagnoses.length > 0 && (
                      <div className="rounded-lg divide-y divide-[#191919]/8 dark:divide-stone-800 border border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 overflow-hidden">
                        {draftDiagnoses.map((d, idx) => (
                          <div
                            key={`${d.icd10Code}-${idx}`}
                            className="px-4 py-3 flex items-center justify-between gap-4 text-sm"
                          >
                            <div>
                              <span className="font-mono font-semibold text-[#8c003b] dark:text-[#ffc712]">
                                {d.icd10Code}
                              </span>{' '}
                              · <span className="font-medium text-[#191919] dark:text-stone-100">{d.description}</span>{' '}
                              <span className="text-xs text-[#191919]/60 dark:text-stone-400">
                                ({formatStatusLabel(d.diagnosisType)})
                              </span>
                              {d.notes && (
                                <span className="block text-xs text-[#191919]/60 dark:text-stone-400 mt-0.5">{d.notes}</span>
                              )}
                            </div>
                            {activeConsultation?.status !== 'FINALIZED' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftDiagnoses((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="text-xs font-medium underline text-[#191919]/65 dark:text-stone-400 hover:text-[#8c003b] dark:hover:text-[#ffc712]"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {activeConsultation?.status !== 'FINALIZED' ? (
                      <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-3 pt-4 border-t border-[#191919]/10 dark:border-stone-800">
                        <button
                          type="button"
                          disabled={savingConsult}
                          onClick={() => void handleSaveConsultation(false)}
                          className="w-full sm:w-auto px-5 py-2.5 rounded-md text-sm font-medium border border-[#191919]/25 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors disabled:opacity-50"
                        >
                          Save Draft
                        </button>
                        <button
                          type="button"
                          disabled={savingConsult}
                          onClick={() => void handleSaveConsultation(true)}
                          className="w-full sm:w-auto px-6 py-2.5 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 shadow-xs"
                        >
                          {savingConsult ? 'Saving...' : 'Finalize & Lock Consultation'}
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-700/20 dark:border-emerald-500/30 rounded-lg px-4 py-3">
                        This consultation is finalized and protected against silent overwrite. To
                        amend a finalized field, open the Records & Amendments tab.
                      </p>
                    )}
                  </section>

                  {/* Electronic Prescription Authoring */}
                  <section className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-5">
                    <div className="pb-3 border-b border-[#191919]/8 dark:border-stone-800">
                      <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                        3. Author Electronic Prescription
                      </h2>
                      <p className="mt-1 text-xs text-[#191919]/60 dark:text-stone-400">
                        Select medicines from the pharmacy catalogue (stock levels are read-only
                        for clinicians). Save the consultation above first to attach prescriptions.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-3">
                      <div className="sm:col-span-2 xl:col-span-2">
                        <label htmlFor="rx-med" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Medicine
                        </label>
                        <select
                          id="rx-med"
                          value={rxMedId}
                          onChange={(e) => setRxMedId(e.target.value)}
                          className={INPUT_CLASS}
                        >
                          {medicines.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} {m.strength} (Stock: {m.availableQuantity} {m.unit})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="rx-dos" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Dosage
                        </label>
                        <input
                          id="rx-dos"
                          value={rxDosage}
                          onChange={(e) => setRxDosage(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="rx-freq" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Frequency
                        </label>
                        <input
                          id="rx-freq"
                          value={rxFrequency}
                          onChange={(e) => setRxFrequency(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="rx-dur" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Duration
                        </label>
                        <input
                          id="rx-dur"
                          value={rxDuration}
                          onChange={(e) => setRxDuration(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="rx-qty" className="block text-xs font-medium text-[#191919]/65 dark:text-stone-400">
                          Qty Prescribed
                        </label>
                        <input
                          id="rx-qty"
                          type="number"
                          min={1}
                          value={rxQty}
                          onChange={(e) => setRxQty(e.target.value)}
                          className={`${INPUT_CLASS} font-mono`}
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <input
                        type="text"
                        value={rxInstructions}
                        onChange={(e) => setRxInstructions(e.target.value)}
                        placeholder="Administration instructions"
                        className="w-full sm:flex-1 px-3 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleAddRxItem}
                        className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-md text-xs font-semibold text-white bg-[#191919] dark:bg-stone-700 hover:bg-[#8c003b] dark:hover:bg-[#8c003b] transition-colors whitespace-nowrap"
                      >
                        Add Medicine Item
                      </button>
                    </div>

                    {draftRxItems.length > 0 && (
                      <div className="space-y-3">
                        <div className="rounded-lg divide-y divide-[#191919]/8 dark:divide-stone-800 border border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 overflow-hidden">
                          {draftRxItems.map((item, idx) => (
                            <div
                              key={`${item.medicineId}-${idx}`}
                              className="px-4 py-3 flex items-center justify-between gap-4 text-sm text-[#191919] dark:text-stone-200"
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-[#191919] dark:text-stone-100">
                                  {item.medicineName} ({item.strength})
                                </span>{' '}
                                · {item.dosage} · {item.frequency} · {item.duration} · Qty:{' '}
                                <span className="font-mono font-semibold text-[#8c003b] dark:text-[#ffc712]">
                                  {item.quantityPrescribed}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftRxItems((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="text-xs font-medium underline text-[#191919]/65 dark:text-stone-400 hover:text-[#8c003b] dark:hover:text-[#ffc712] shrink-0"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                          <input
                            type="text"
                            value={rxNotes}
                            onChange={(e) => setRxNotes(e.target.value)}
                            placeholder="Pharmacist counseling notes (optional)"
                            className="w-full sm:flex-1 px-3 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={savingRx || !activeConsultation}
                            onClick={() => void handleSubmitPrescription()}
                            className="w-full sm:w-auto px-6 py-2.5 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 whitespace-nowrap shadow-xs"
                          >
                            {savingRx ? 'Submitting...' : 'Submit E-Prescription to Pharmacy'}
                          </button>
                        </div>
                      </div>
                    )}

                    {activeConsultation?.prescriptions && activeConsultation.prescriptions.length > 0 && (
                      <div className="pt-4 border-t border-[#191919]/10 dark:border-stone-800">
                        <p className="text-xs font-semibold text-[#191919] dark:text-stone-100">
                          Issued Prescriptions for This Consultation
                        </p>
                        {activeConsultation.prescriptions.map((rx) => (
                          <p key={rx.id} className="mt-1 text-xs font-mono text-[#8c003b] dark:text-[#ffc712]">
                            {rx.prescriptionNumber} · Status: {formatStatusLabel(rx.status)} ·{' '}
                            {rx.items.length} item(s)
                          </p>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Direct Clinician-to-Student Notice */}
                  <section className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-3">
                    <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100 pb-2 border-b border-[#191919]/8 dark:border-stone-800">
                      Send Direct Follow-Up Notice to {selectedAppointment.patient?.legalName}
                    </h2>
                    <p className="text-xs text-[#191919]/65 dark:text-stone-400">
                      Messages sent here appear immediately in the student&apos;s portal notifications and SMS log (omit sensitive diagnoses).
                    </p>
                    <form onSubmit={handleSendPatientNotice} className="flex flex-col sm:flex-row gap-3">
                      <input
                        value={patientNoticeText}
                        onChange={(e) => setPatientNoticeText(e.target.value)}
                        placeholder="e.g., Please collect your prescription from the USTED Pharmacy and return in 48 hours."
                        required
                        minLength={5}
                        maxLength={320}
                        className="flex-1 px-3 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={sendingPatientNotice}
                        className="w-full sm:w-auto px-5 py-2 rounded-md text-xs font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        {sendingPatientNotice ? 'Sending...' : 'Send Notice'}
                      </button>
                    </form>
                  </section>

                  {/* Previous Consultations Reference */}
                  {patientHistory.length > 0 && (
                    <section className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-3">
                      <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100 pb-2 border-b border-[#191919]/8 dark:border-stone-800">
                        Patient Previous Consultations ({patientHistory.length})
                      </h2>
                      <div className="divide-y divide-[#191919]/8 dark:divide-stone-800 text-sm">
                        {patientHistory.map((h) => (
                          <div key={h.id} className="py-3">
                            <p className="font-mono text-xs text-[#191919]/60 dark:text-stone-400">
                              {formatDateTime(h.createdAt)} · {h.doctor?.fullName} ·{' '}
                              <span className={clinicalStatusClass(h.status)}>
                                {formatStatusLabel(h.status)}
                              </span>
                            </p>
                            <p className="mt-1 text-[#191919] dark:text-stone-200">{h.assessmentSummary}</p>
                            {h.diagnoses.length > 0 && (
                              <p className="mt-0.5 text-xs font-mono text-[#8c003b] dark:text-[#ffc712]">
                                {h.diagnoses.map((d) => `${d.icd10Code} ${d.description}`).join(' · ')}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                    Clinical Records & Controlled Amendments
                  </h1>
                  <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                    Finalized clinical records are immutable. Authorized doctors may append
                    justified amendments which preserve the original record and generate an audit
                    trail.
                  </p>
                </div>
                <select
                  value={historyPatientId}
                  onChange={(e) => {
                    setHistoryPatientId(e.target.value);
                    setAmendTarget(null);
                  }}
                  className="w-full sm:w-auto px-3.5 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                >
                  {patients.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.legalName} ({pt.patientNumber})
                    </option>
                  ))}
                </select>
              </div>

              {amendTarget && (
                <form
                  onSubmit={handleSubmitAmendment}
                  className="rounded-xl border-2 border-[#8c003b]/35 dark:border-[#ffc712]/40 bg-white dark:bg-stone-900 shadow-md p-5 sm:p-6 space-y-4"
                >
                  <div className="flex items-center justify-between border-b border-[#191919]/10 dark:border-stone-800 pb-3">
                    <h2 className="font-display text-lg font-semibold text-[#191919] dark:text-stone-100">
                      Request Controlled Clinical Amendment
                    </h2>
                    <button
                      type="button"
                      onClick={() => setAmendTarget(null)}
                      className="text-xs font-medium underline text-[#191919]/65 dark:text-stone-400 hover:text-[#8c003b] dark:hover:text-[#ffc712]"
                    >
                      Close
                    </button>
                  </div>
                  <p className="text-xs text-[#191919]/65 dark:text-stone-400">
                    The original finalized value will be preserved untouched. Your user ID,
                    timestamp, justification, and field change will be persisted atomically.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="am-field" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                        Field to Amend
                      </label>
                      <select
                        id="am-field"
                        value={amendField}
                        onChange={(e) =>
                          setAmendField(
                            e.target.value as
                              | 'subjective'
                              | 'objective'
                              | 'assessmentSummary'
                              | 'plan'
                              | 'followUpNotes'
                          )
                        }
                        className={INPUT_CLASS}
                      >
                        <option value="subjective">Subjective</option>
                        <option value="objective">Objective</option>
                        <option value="assessmentSummary">Assessment Summary</option>
                        <option value="plan">Treatment Plan</option>
                        <option value="followUpNotes">Follow-Up Notes</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="am-reason" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                        Clinical Justification (min. 10 characters) *
                      </label>
                      <input
                        id="am-reason"
                        required
                        minLength={10}
                        value={amendReason}
                        onChange={(e) => setAmendReason(e.target.value)}
                        placeholder="e.g., Updated treatment duration following lab confirmation"
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-[#191919]/60 dark:text-stone-400 bg-[#faf9f7] dark:bg-stone-950/60 rounded-md p-3 border border-[#191919]/8 dark:border-stone-800">
                      <span className="font-semibold text-[#191919] dark:text-stone-100">Original Preserved Value:</span>{' '}
                      {amendTarget[amendField] || '—'}
                    </p>
                    <label htmlFor="am-val" className="block mt-3 text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Amended Clinical Text *
                    </label>
                    <textarea
                      id="am-val"
                      rows={3}
                      required
                      value={amendUpdatedValue}
                      onChange={(e) => setAmendUpdatedValue(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={amendBusy}
                    className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 shadow-xs"
                  >
                    {amendBusy ? 'Recording Amendment...' : 'Submit Audited Amendment'}
                  </button>
                </form>
              )}

              {selectedHistoryRecords.length === 0 ? (
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-6 text-sm text-[#191919]/60 dark:text-stone-400">
                  No consultation records found for the selected patient.
                </div>
              ) : (
                <div className="space-y-5">
                  {selectedHistoryRecords.map((rec) => (
                    <article
                      key={rec.id}
                      className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#191919]/10 dark:border-stone-800 pb-3.5">
                        <div>
                          <p className="text-sm font-semibold text-[#191919] dark:text-stone-100">
                            {rec.appointment?.appointmentNumber || 'Encounter'} ·{' '}
                            {formatDateTime(rec.createdAt)}
                          </p>
                          <p className="text-xs font-mono text-[#191919]/60 dark:text-stone-400 mt-0.5">
                            Clinician: {rec.doctor?.fullName} · Status:{' '}
                            <span className={clinicalStatusClass(rec.status)}>
                              {formatStatusLabel(rec.status)}
                            </span>
                          </p>
                        </div>
                        {rec.status === 'FINALIZED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setAmendTarget(rec);
                              setAmendField('plan');
                              setAmendUpdatedValue(rec.plan);
                            }}
                            className="px-4 py-1.5 rounded-md text-xs font-semibold border border-[#8c003b] dark:border-[#ffc712] text-[#8c003b] dark:text-[#ffc712] hover:bg-[#8c003b] hover:text-white dark:hover:bg-[#ffc712] dark:hover:text-[#191919] transition-colors"
                          >
                            Request Amendment
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                        <div>
                          <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">Subjective</p>
                          <p className="mt-1 text-[#191919]/80 dark:text-stone-300 leading-relaxed">{rec.subjective}</p>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">Objective</p>
                          <p className="mt-1 text-[#191919]/80 dark:text-stone-300 leading-relaxed">{rec.objective}</p>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">Assessment</p>
                          <p className="mt-1 text-[#191919]/80 dark:text-stone-300 leading-relaxed">{rec.assessmentSummary}</p>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">Plan</p>
                          <p className="mt-1 text-[#191919]/80 dark:text-stone-300 leading-relaxed">{rec.plan}</p>
                        </div>
                      </div>

                      {rec.amendments.length > 0 && (
                        <div className="pt-3.5 border-t border-[#191919]/10 dark:border-stone-800 space-y-2.5">
                          <p className="text-xs font-semibold text-[#191919] dark:text-stone-100">
                            Amendment Audit History ({rec.amendments.length})
                          </p>
                          {rec.amendments.map((am) => (
                            <div
                              key={am.id}
                              className="p-3.5 rounded-lg bg-[#faf9f7] dark:bg-stone-950/60 border border-[#191919]/8 dark:border-stone-800 text-xs space-y-1 text-[#191919]/80 dark:text-stone-300"
                            >
                              <p className="font-mono text-[#191919]/65 dark:text-stone-400">
                                {formatDateTime(am.createdAt)} · Amended by {am.amendedBy?.fullName} ·
                                Field: {am.fieldChanged}
                              </p>
                              <p>
                                <span className="font-semibold text-[#191919] dark:text-stone-100">Reason:</span>{' '}
                                {am.reason}
                              </p>
                              <p className="text-[#191919]/65 dark:text-stone-400">
                                <span className="font-semibold text-[#191919] dark:text-stone-100">
                                  Preserved Original:
                                </span>{' '}
                                {am.previousValue}
                              </p>
                              <p className="text-[#8c003b] dark:text-[#ffc712] font-medium">
                                <span className="font-semibold text-[#191919] dark:text-stone-100">
                                  Amended Addendum:
                                </span>{' '}
                                {am.updatedValue}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </WorkspaceLayout>
  );
}
