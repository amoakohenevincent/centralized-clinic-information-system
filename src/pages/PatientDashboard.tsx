import { useEffect, useState, useCallback } from 'react';
import { Printer } from 'lucide-react';
import { WorkspaceLayout } from '../components/WorkspaceLayout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DashboardSkeleton } from '../components/ShimmerSkeleton';
import { PrintableSlipData, PrintableSlipModal } from '../components/PrintableSlipModal';
import { VisitProgressTracker } from '../components/VisitProgressTracker';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useClinicSync } from '../hooks/useClinicSync';
import { api, extractApiError } from '../services/api';
import {
  AppointmentRecord,
  ConsultationRecord,
  DoctorSummary,
  PrescriptionRecord,
  SMSLogRecord,
  formatDateTime,
  formatStatusLabel,
} from '../types/ccis';

interface SlotOption {
  startTime: string;
  endTime: string;
  available: boolean;
}

function statusTextClass(status: string): string {
  switch (status) {
    case 'COMPLETED':
    case 'FULFILLED':
    case 'DELIVERED':
    case 'SENT':
      return 'text-emerald-700 dark:text-emerald-400 font-semibold';
    case 'CHECKED_IN':
    case 'IN_CONSULTATION':
      return 'text-[#8c003b] dark:text-[#ffc712] font-semibold';
    case 'PENDING':
    case 'PARTIALLY_DISPENSED':
    case 'PENDING_BACKORDER':
      return 'text-amber-700 dark:text-amber-400 font-semibold';
    case 'CANCELLED':
      return 'text-[#191919]/50 dark:text-stone-500 font-medium';
    default:
      return 'text-[#191919]/80 dark:text-stone-300 font-medium';
  }
}

const INPUT_CLASS =
  'mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none transition-colors';

export function PatientDashboard() {
  const { user, patient, refreshProfile } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('overview');
  const [printSlip, setPrintSlip] = useState<PrintableSlipData | null>(null);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [consultations, setConsultations] = useState<ConsultationRecord[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [smsLogs, setSmsLogs] = useState<SMSLogRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Booking form state (defaults to today so new bookings sync immediately with today's clinic queue)
  const [selectedDoctor, setSelectedDoctor] = useState('');
  const [bookingDate, setBookingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<SlotOption | null>(null);
  const [visitReason, setVisitReason] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);

  // Cancellation dialog
  const [cancelTarget, setCancelTarget] = useState<AppointmentRecord | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);

  // Profile form
  const [preferredName, setPreferredName] = useState(patient?.preferredName || '');
  const [phone, setPhone] = useState(patient?.phone || '');
  const [address, setAddress] = useState(patient?.address || '');
  const [emergencyContactName, setEmergencyContactName] = useState(
    patient?.emergencyContactName || ''
  );
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(
    patient?.emergencyContactPhone || ''
  );
  const [profileBusy, setProfileBusy] = useState(false);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const [aptRes, rxRes, smsRes, docRes] = await Promise.all([
          api.get<{ appointments: AppointmentRecord[] }>('/appointments'),
          api.get<{ prescriptions: PrescriptionRecord[] }>('/prescriptions'),
          api.get<{ smsLogs: SMSLogRecord[] }>('/notifications/sms'),
          api.get<{ doctors: DoctorSummary[] }>('/auth/doctors'),
        ]);
        setAppointments(aptRes.data.appointments);
        setPrescriptions(rxRes.data.prescriptions);
        setSmsLogs(smsRes.data.smsLogs);
        setDoctors(docRes.data.doctors);

        if (docRes.data.doctors.length > 0 && !selectedDoctor) {
          setSelectedDoctor(docRes.data.doctors[0].id);
        }

        if (user?.patientId) {
          const consRes = await api.get<{ consultations: ConsultationRecord[] }>(
            `/consultations/patient/${user.patientId}`
          );
          setConsultations(consRes.data.consultations);
        }
      } catch (err) {
        if (!silent) setError(extractApiError(err, 'Unable to load patient portal data.'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user?.patientId, selectedDoctor]
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useClinicSync({
    currentRole: user?.role,
    onRefresh: () => loadData(true),
    onEvent: (event) => {
      toast.info(event.summary, 'Live Clinic Update');
    },
  });

  useEffect(() => {
    if (patient) {
      setPreferredName(patient.preferredName || '');
      setPhone(patient.phone);
      setAddress(patient.address);
      setEmergencyContactName(patient.emergencyContactName);
      setEmergencyContactPhone(patient.emergencyContactPhone);
    }
  }, [patient]);

  useEffect(() => {
    if (!selectedDoctor || !bookingDate) return;
    let active = true;
    api
      .get<{ slots: SlotOption[] }>('/appointments/slots', {
        params: { doctorId: selectedDoctor, date: bookingDate },
      })
      .then((res) => {
        if (!active) return;
        setSlots(res.data.slots);
        setSelectedSlot(null);
      })
      .catch(() => {
        if (active) setSlots([]);
      });
    return () => {
      active = false;
    };
  }, [selectedDoctor, bookingDate]);

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctor || !selectedSlot) {
      setError('Please select a clinician and an available time slot.');
      return;
    }
    setBookingBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{
        appointment: AppointmentRecord;
        smsNotification?: SMSLogRecord;
      }>('/appointments', {
        doctorId: selectedDoctor,
        appointmentDate: bookingDate,
        startTime: selectedSlot.startTime,
        endTime: selectedSlot.endTime,
        appointmentType: 'SCHEDULED',
        reason: visitReason,
      });
      setVisitReason('');
      setSelectedSlot(null);
      const bookedMsg = `Appointment ${res.data.appointment.appointmentNumber} booked for ${bookingDate} at ${res.data.appointment.startTime}. SMS status: ${res.data.smsNotification?.deliveryStatus || 'Logged'}.`;
      setNotice(bookedMsg);
      toast.success(bookedMsg, 'Appointment confirmed');
      await loadData();
      setActiveTab('appointments');
    } catch (err) {
      const msg = extractApiError(err, 'Unable to complete appointment booking.');
      setError(msg);
      toast.error(msg, 'Booking failed');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCancelAppointment = async () => {
    if (!cancelTarget) return;
    setCancelBusy(true);
    setError(null);
    try {
      await api.patch(`/appointments/${cancelTarget.id}/cancel`, {
        reason: 'Cancelled via Patient Self-Service Portal',
      });
      const msg = `Appointment ${cancelTarget.appointmentNumber} has been cancelled.`;
      setNotice(msg);
      toast.info(msg, 'Appointment cancelled');
      setCancelTarget(null);
      await loadData();
    } catch (err) {
      const msg = extractApiError(err, 'Unable to cancel appointment.');
      setError(msg);
      toast.error(msg, 'Cancellation failed');
    } finally {
      setCancelBusy(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.patientId) return;
    setProfileBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.put(`/patients/${user.patientId}`, {
        preferredName,
        phone,
        address,
        emergencyContactName,
        emergencyContactPhone,
      });
      await refreshProfile();
      const msg = 'Your personal contact details have been updated.';
      setNotice(msg);
      toast.success(msg, 'Profile saved');
    } catch (err) {
      const msg = extractApiError(err, 'Unable to update profile.');
      setError(msg);
      toast.error(msg, 'Update failed');
    } finally {
      setProfileBusy(false);
    }
  };

  const openAppointmentSlip = (apt: AppointmentRecord) => {
    setPrintSlip({
      documentType: 'Outpatient Appointment Slip',
      referenceNumber: apt.appointmentNumber,
      issuedAt: formatDateTime(apt.createdAt),
      fields: [
        { label: 'Patient Name', value: patient?.legalName || user?.fullName || 'USTED Patient' },
        { label: 'Patient Number', value: patient?.patientNumber || '—', mono: true },
        { label: 'USTED Campus ID', value: patient?.campusId || '—', mono: true },
        { label: 'Appointment Date', value: apt.appointmentDate, mono: true },
        { label: 'Time Window', value: `${apt.startTime} – ${apt.endTime}`, mono: true },
        { label: 'Assigned Clinician', value: apt.doctor?.fullName || 'Campus Medical Officer' },
        { label: 'Visit Type', value: formatStatusLabel(apt.appointmentType) },
        {
          label: 'Current Status',
          value: `${formatStatusLabel(apt.status)}${apt.queuePosition ? ` · Queue #${apt.queuePosition}` : ''}`,
        },
      ],
      itemsHeading: 'Reason for Consultation',
      items: [{ primary: apt.reason || 'Outpatient clinical consultation' }],
      footerNote:
        'Arrive 10 minutes before your slot and present this slip with your USTED Student or Staff ID at the Clinic Reception Desk.',
    });
  };

  const openPrescriptionSlip = (rx: PrescriptionRecord) => {
    setPrintSlip({
      documentType: 'Campus Pharmacy Prescription Slip',
      referenceNumber: rx.prescriptionNumber,
      issuedAt: formatDateTime(rx.createdAt),
      fields: [
        { label: 'Patient Name', value: patient?.legalName || user?.fullName || 'USTED Patient' },
        { label: 'Patient Number', value: patient?.patientNumber || '—', mono: true },
        { label: 'USTED Campus ID', value: patient?.campusId || '—', mono: true },
        { label: 'Prescribing Clinician', value: rx.doctor?.fullName || 'USTED Medical Officer' },
        { label: 'Dispensing Status', value: formatStatusLabel(rx.status) },
        {
          label: 'Ready / Fulfilled Time',
          value: rx.fulfilledAt ? formatDateTime(rx.fulfilledAt) : 'Pending pharmacy completion',
          mono: true,
        },
      ],
      itemsHeading: 'Prescribed Medications',
      items: rx.items.map((item) => ({
        primary: `${item.medicineName} (${item.strength})`,
        secondary: `${item.dosage} · ${item.frequency} · ${item.duration}${item.instructions ? ` — ${item.instructions}` : ''}`,
        right: `${item.quantityDispensed}/${item.quantityPrescribed} dispensed`,
      })),
      footerNote:
        'Present this slip and your USTED ID at the Kumasi (Tanoso) or Asante-Mampong Campus Pharmacy Dispensary.',
    });
  };

  const upcomingAppointments = appointments.filter((a) =>
    ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'].includes(a.status)
  );
  const activePrescriptions = prescriptions.filter((p) => p.status !== 'FULFILLED');

  const trackedVisit =
    upcomingAppointments.find((a) => a.status === 'IN_CONSULTATION') ||
    upcomingAppointments.find((a) => a.status === 'CHECKED_IN') ||
    upcomingAppointments[0] ||
    appointments.find((a) => a.status === 'COMPLETED') ||
    null;

  const trackedPrescription = trackedVisit
    ? prescriptions.find((rx) => rx.status !== 'FULFILLED') || prescriptions[0]
    : undefined;

  return (
    <WorkspaceLayout
      workspaceTitle="Patient Portal"
      activeTab={activeTab}
      onSelectTab={(id) => {
        setActiveTab(id);
        setError(null);
      }}
      navItems={[
        { id: 'overview', label: 'Overview' },
        { id: 'book', label: 'Book Appointment' },
        { id: 'appointments', label: 'Appointments', count: upcomingAppointments.length },
        { id: 'history', label: 'Medical History', count: consultations.length },
        { id: 'prescriptions', label: 'Prescriptions', count: prescriptions.length },
        { id: 'profile', label: 'Profile & SMS', count: smsLogs.length },
      ]}
      topAction={
        <button
          type="button"
          onClick={() => setActiveTab('book')}
          className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors whitespace-nowrap shadow-xs"
        >
          Book Appointment
        </button>
      }
      quickActions={[
        {
          id: 'book-slot',
          label: 'Schedule a New Clinic Appointment',
          hint: 'Book',
          onSelect: () => setActiveTab('book'),
        },
        {
          id: 'refresh-portal',
          label: 'Refresh Portal Data',
          hint: 'Sync',
          onSelect: () => {
            void loadData();
            toast.info('Refreshing your clinic records...');
          },
        },
        ...(trackedVisit
          ? [
              {
                id: 'print-latest-slip',
                label: `Print Slip for ${trackedVisit.appointmentNumber}`,
                hint: 'PDF / Print',
                onSelect: () => openAppointmentSlip(trackedVisit),
              },
            ]
          : []),
      ]}
    >
      {error && (
        <div
          role="alert"
          className="mb-6 p-4 rounded-lg border border-[#8c003b]/30 dark:border-rose-500/40 bg-[#8c003b]/[0.05] dark:bg-rose-950/40 text-sm text-[#8c003b] dark:text-rose-300 font-medium"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="mb-6 p-4 rounded-lg border border-emerald-700/25 dark:border-emerald-500/35 bg-emerald-50/80 dark:bg-emerald-950/35 text-sm text-emerald-900 dark:text-emerald-200"
        >
          {notice}
        </div>
      )}

      {loading ? (
        <DashboardSkeleton kpiCount={4} rows={4} />
      ) : (
        <>
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div>
                <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  Welcome, {patient?.preferredName || user?.fullName}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-[#191919]/60 dark:text-stone-400 font-mono tabular-nums break-words">
                  {patient?.patientNumber} · Campus ID: {patient?.campusId} · {patient?.category} ·{' '}
                  {patient?.normalizedPhone}
                </p>
              </div>

              {/* Metrics Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/35 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">
                    Upcoming Appointments
                  </p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-[#191919] dark:text-stone-50">
                    {upcomingAppointments.length}
                  </p>
                </div>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/35 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">
                    Completed Consultations
                  </p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-[#191919] dark:text-stone-50">
                    {consultations.length}
                  </p>
                </div>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/35 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">
                    Pending Pharmacy Pickup
                  </p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-[#8c003b] dark:text-[#ffc712]">
                    {activePrescriptions.length}
                  </p>
                </div>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/35 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">
                    SMS Notifications
                  </p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-[#191919] dark:text-stone-50">
                    {smsLogs.length}
                  </p>
                </div>
              </div>

              {/* Live 4-Stage Visual Queue / Visit Progress Tracker */}
              {trackedVisit && (
                <VisitProgressTracker
                  appointment={trackedVisit}
                  relatedPrescription={trackedPrescription}
                  onPrintSlip={openAppointmentSlip}
                />
              )}

              {/* Upcoming Appointments */}
              <section className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#191919]/10 dark:border-stone-800">
                  <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                    Upcoming Appointments
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('book')}
                    className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline whitespace-nowrap"
                  >
                    Schedule New Visit
                  </button>
                </div>
                {upcomingAppointments.length === 0 ? (
                  <p className="px-5 py-7 text-sm text-[#191919]/60 dark:text-stone-400">
                    You have no upcoming appointments. Book a consultation slot online at any time.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                          <th className="py-3 px-5 font-semibold">Reference</th>
                          <th className="py-3 px-4 font-semibold">Date & Time</th>
                          <th className="py-3 px-4 font-semibold">Clinician</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-5 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                        {upcomingAppointments.map((apt) => (
                          <tr
                            key={apt.id}
                            className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                          >
                            <td className="py-3.5 px-5 font-mono text-xs tabular-nums">
                              {apt.appointmentNumber}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                              {apt.appointmentDate} · {apt.startTime}–{apt.endTime}
                            </td>
                            <td className="py-3.5 px-4 font-medium text-[#191919] dark:text-stone-100">
                              {apt.doctor?.fullName}
                            </td>
                            <td className={`py-3.5 px-4 text-xs whitespace-nowrap ${statusTextClass(apt.status)}`}>
                              {formatStatusLabel(apt.status)}
                              {apt.queuePosition ? ` · Queue #${apt.queuePosition}` : ''}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-3">
                              <button
                                type="button"
                                onClick={() => openAppointmentSlip(apt)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                Slip
                              </button>
                              {apt.status === 'BOOKED' ? (
                                <button
                                  type="button"
                                  onClick={() => setCancelTarget(apt)}
                                  className="text-xs font-medium text-[#191919]/80 dark:text-stone-300 underline hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors"
                                >
                                  Cancel
                                </button>
                              ) : (
                                <span className="text-xs text-[#191919]/45 dark:text-stone-500">
                                  In Progress
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Recent SMS Updates */}
              <section className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#191919]/10 dark:border-stone-800">
                  <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                    Recent Clinic Notifications (SMS)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('profile')}
                    className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline whitespace-nowrap"
                  >
                    View All
                  </button>
                </div>
                {smsLogs.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-[#191919]/60 dark:text-stone-400">
                    No SMS notifications recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                    {smsLogs.slice(0, 4).map((log) => (
                      <div
                        key={log.id}
                        className="px-5 py-3.5 hover:bg-[#8c003b]/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <p className="text-xs text-[#191919]/60 dark:text-stone-400 font-mono tabular-nums">
                          {formatStatusLabel(log.messageType)} ·{' '}
                          <span className={statusTextClass(log.deliveryStatus)}>{log.deliveryStatus}</span>{' '}
                          ({log.provider}) · {formatDateTime(log.createdAt)}
                        </p>
                        <p className="mt-1 text-sm text-[#191919] dark:text-stone-200">
                          {log.messageContent}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'book' && (
            <div className="max-w-3xl space-y-6">
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  Book USTED Health Services Appointment
                </h1>
                <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                  Select a clinician and date to view real-time slot availability. Overlapping
                  bookings are automatically prevented.
                </p>
              </div>

              <form
                onSubmit={handleBookAppointment}
                className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-6"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                  <div className="min-w-0">
                    <label
                      htmlFor="book-doctor"
                      className="block text-sm font-medium text-[#191919] dark:text-stone-200"
                    >
                      Select Clinician
                    </label>
                    <select
                      id="book-doctor"
                      value={selectedDoctor}
                      onChange={(e) => setSelectedDoctor(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      {doctors.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {doc.fullName} — {doc.specialization || 'General Medicine'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0">
                    <label
                      htmlFor="book-date"
                      className="block text-sm font-medium text-[#191919] dark:text-stone-200"
                    >
                      Appointment Date
                    </label>
                    <input
                      id="book-date"
                      type="date"
                      value={bookingDate}
                      min={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setBookingDate(e.target.value)}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                </div>

                <div>
                  <p className="text-sm font-medium text-[#191919] dark:text-stone-200">
                    Available 30-Minute Time Slots
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {slots.map((slot) => {
                      const isSelected = selectedSlot?.startTime === slot.startTime;
                      return (
                        <button
                          key={slot.startTime}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => setSelectedSlot(slot)}
                          className={`py-2.5 px-2.5 min-h-[42px] rounded-md text-xs font-mono tabular-nums border transition-colors ${
                            !slot.available
                              ? 'border-[#191919]/10 dark:border-stone-800 text-[#191919]/35 dark:text-stone-600 bg-[#f7f6f4] dark:bg-stone-950/60 cursor-not-allowed line-through'
                              : isSelected
                                ? 'border-[#8c003b] bg-[#8c003b] text-white font-semibold shadow-xs'
                                : 'border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-200 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712]'
                          }`}
                        >
                          {slot.startTime}–{slot.endTime}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="book-reason"
                    className="block text-sm font-medium text-[#191919] dark:text-stone-200"
                  >
                    Reason for Visit *
                  </label>
                  <textarea
                    id="book-reason"
                    rows={3}
                    required
                    minLength={4}
                    value={visitReason}
                    onChange={(e) => setVisitReason(e.target.value)}
                    placeholder="Briefly describe your symptoms or purpose of consultation..."
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#191919]/10 dark:border-stone-800">
                  <button
                    type="submit"
                    disabled={bookingBusy || !selectedSlot}
                    className="w-full sm:w-auto px-6 py-2.5 min-h-[44px] rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 shadow-xs"
                  >
                    {bookingBusy ? 'Booking...' : 'Confirm Appointment'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'appointments' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  Appointment History
                </h1>
                <button
                  type="button"
                  onClick={() => setActiveTab('book')}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-md text-xs font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors whitespace-nowrap shadow-xs"
                >
                  Book New Appointment
                </button>
              </div>

              {appointments.length === 0 ? (
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-6 text-sm text-[#191919]/60 dark:text-stone-400">
                  No appointment history found.
                </div>
              ) : (
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                          <th className="py-3 px-5 font-semibold">Appointment #</th>
                          <th className="py-3 px-4 font-semibold">Date & Slot</th>
                          <th className="py-3 px-4 font-semibold">Clinician</th>
                          <th className="py-3 px-4 font-semibold">Reason</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-5 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                        {appointments.map((apt) => (
                          <tr
                            key={apt.id}
                            className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                          >
                            <td className="py-3.5 px-5 font-mono text-xs tabular-nums">
                              {apt.appointmentNumber}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                              {apt.appointmentDate} · {apt.startTime}
                            </td>
                            <td className="py-3.5 px-4 font-medium whitespace-nowrap text-[#191919] dark:text-stone-100">
                              {apt.doctor?.fullName}
                            </td>
                            <td className="py-3.5 px-4 max-w-xs text-[#191919]/75 dark:text-stone-300">
                              {apt.reason}
                            </td>
                            <td className={`py-3.5 px-4 text-xs whitespace-nowrap ${statusTextClass(apt.status)}`}>
                              {formatStatusLabel(apt.status)}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-3">
                              <button
                                type="button"
                                onClick={() => openAppointmentSlip(apt)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                Print Slip
                              </button>
                              {apt.status === 'BOOKED' && (
                                <button
                                  type="button"
                                  onClick={() => setCancelTarget(apt)}
                                  className="text-xs font-medium underline text-[#191919]/80 dark:text-stone-300 hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors"
                                >
                                  Cancel
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  Authorized Medical History
                </h1>
                <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                  Read-only clinical consultation summaries recorded by campus clinicians. Clinical
                  records cannot be altered from the patient portal.
                </p>
              </div>

              {consultations.length === 0 ? (
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-6 text-sm text-[#191919]/60 dark:text-stone-400">
                  No completed clinical consultations yet.
                </div>
              ) : (
                <div className="space-y-5">
                  {consultations.map((cons) => (
                    <article
                      key={cons.id}
                      className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-5"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#191919]/10 dark:border-stone-800 pb-3.5">
                        <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                          Consultation · {cons.appointment?.appointmentDate || formatDateTime(cons.createdAt)}
                        </h2>
                        <p className="text-xs font-mono text-[#191919]/60 dark:text-stone-400">
                          {cons.doctor?.fullName} ·{' '}
                          <span className={statusTextClass(cons.status)}>
                            {formatStatusLabel(cons.status)}
                          </span>
                        </p>
                      </div>

                      {cons.vitalSigns && (
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 p-4 rounded-lg bg-[#faf9f7] dark:bg-stone-950/60 border border-[#191919]/8 dark:border-stone-800 text-xs font-mono tabular-nums">
                          <div>
                            <span className="text-[#191919]/55 dark:text-stone-400 block">
                              Blood Pressure
                            </span>
                            <span className="mt-0.5 text-sm font-semibold text-[#191919] dark:text-stone-100 block">
                              {cons.vitalSigns.systolicBp}/{cons.vitalSigns.diastolicBp} mmHg
                            </span>
                          </div>
                          <div>
                            <span className="text-[#191919]/55 dark:text-stone-400 block">
                              Heart Rate / Temp
                            </span>
                            <span className="mt-0.5 text-sm font-semibold text-[#191919] dark:text-stone-100 block">
                              {cons.vitalSigns.heartRate} bpm · {cons.vitalSigns.temperatureC} °C
                            </span>
                          </div>
                          <div>
                            <span className="text-[#191919]/55 dark:text-stone-400 block">SpO2</span>
                            <span className="mt-0.5 text-sm font-semibold text-[#191919] dark:text-stone-100 block">
                              {cons.vitalSigns.spo2}%
                            </span>
                          </div>
                          <div>
                            <span className="text-[#191919]/55 dark:text-stone-400 block">
                              Calculated BMI (Indicator)
                            </span>
                            <span className="mt-0.5 text-sm font-semibold text-[#8c003b] dark:text-[#ffc712] block">
                              {cons.vitalSigns.bmi} kg/m²
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                        <div>
                          <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                            Subjective
                          </p>
                          <p className="mt-1 text-[#191919]/80 dark:text-stone-300 leading-relaxed">
                            {cons.subjective}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                            Objective
                          </p>
                          <p className="mt-1 text-[#191919]/80 dark:text-stone-300 leading-relaxed">
                            {cons.objective}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                            Assessment
                          </p>
                          <p className="mt-1 text-[#191919]/80 dark:text-stone-300 leading-relaxed">
                            {cons.assessmentSummary}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                            Plan & Follow-Up
                          </p>
                          <p className="mt-1 text-[#191919]/80 dark:text-stone-300 leading-relaxed">
                            {cons.plan}
                          </p>
                          {cons.followUpDate && (
                            <p className="mt-1.5 text-xs font-mono text-[#191919]/60 dark:text-stone-400">
                              Follow-up: {cons.followUpDate}{' '}
                              {cons.followUpNotes ? `· ${cons.followUpNotes}` : ''}
                            </p>
                          )}
                        </div>
                      </div>

                      {cons.diagnoses.length > 0 && (
                        <div className="pt-3.5 border-t border-[#191919]/10 dark:border-stone-800">
                          <p className="text-xs font-semibold text-[#191919] dark:text-stone-100">
                            ICD-10 Diagnoses
                          </p>
                          <ul className="mt-1.5 space-y-1 text-sm">
                            {cons.diagnoses.map((d) => (
                              <li key={d.id} className="text-[#191919]/80 dark:text-stone-300">
                                <span className="font-mono font-semibold text-[#8c003b] dark:text-[#ffc712]">
                                  {d.icd10Code}
                                </span>{' '}
                                · {d.description} ({formatStatusLabel(d.diagnosisType)})
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {cons.amendments.length > 0 && (
                        <div className="pt-3.5 border-t border-[#191919]/10 dark:border-stone-800">
                          <p className="text-xs font-semibold text-[#191919] dark:text-stone-100">
                            Clinical Amendments ({cons.amendments.length})
                          </p>
                          <div className="mt-2 space-y-2 text-xs">
                            {cons.amendments.map((am) => (
                              <div
                                key={am.id}
                                className="p-3.5 rounded-lg bg-[#faf9f7] dark:bg-stone-950/60 border border-[#191919]/8 dark:border-stone-800"
                              >
                                <p className="font-mono text-[#191919]/65 dark:text-stone-400">
                                  Field: {am.fieldChanged} · By {am.amendedBy?.fullName} ·{' '}
                                  {formatDateTime(am.createdAt)}
                                </p>
                                <p className="mt-1 text-[#191919] dark:text-stone-100">
                                  Updated note: {am.updatedValue}
                                </p>
                                <p className="mt-0.5 text-[#191919]/65 dark:text-stone-400">
                                  Reason: {am.reason}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'prescriptions' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  Prescriptions and Collection Status
                </h1>
                <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                  Track your electronic prescriptions and pharmacy fulfillment readiness.
                </p>
              </div>

              {prescriptions.length === 0 ? (
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-6 text-sm text-[#191919]/60 dark:text-stone-400">
                  No prescriptions on record.
                </div>
              ) : (
                <div className="space-y-5">
                  {prescriptions.map((rx) => (
                    <div
                      key={rx.id}
                      className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60">
                        <div>
                          <p className="font-mono text-sm font-semibold text-[#191919] dark:text-stone-100">
                            {rx.prescriptionNumber}
                          </p>
                          <p className="text-xs text-[#191919]/60 dark:text-stone-400 mt-0.5">
                            Prescribed by {rx.doctor?.fullName} · {formatDateTime(rx.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <p className={`text-xs ${statusTextClass(rx.status)}`}>
                            {formatStatusLabel(rx.status)}
                            {rx.fulfilledAt ? ` · Ready since ${formatDateTime(rx.fulfilledAt)}` : ''}
                          </p>
                          <button
                            type="button"
                            onClick={() => openPrescriptionSlip(rx)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-[#191919] dark:text-stone-100 bg-white dark:bg-stone-800 border border-[#191919]/20 dark:border-stone-700 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors whitespace-nowrap"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Print Rx Slip
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px] text-left border-collapse text-sm">
                          <thead>
                            <tr className="border-b border-[#191919]/10 dark:border-stone-800 text-xs text-[#191919]/60 dark:text-stone-400">
                              <th className="py-3 px-5 font-semibold">Medicine</th>
                              <th className="py-3 px-4 font-semibold">Dosage & Frequency</th>
                              <th className="py-3 px-4 font-semibold">Duration</th>
                              <th className="py-3 px-5 font-semibold text-right">Dispensed / Prescribed</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                            {rx.items.map((item) => (
                              <tr
                                key={item.id}
                                className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                              >
                                <td className="py-3 px-5 font-medium text-[#191919] dark:text-stone-100">
                                  {item.medicineName} ({item.strength})
                                  {item.instructions && (
                                    <span className="block text-xs font-normal text-[#191919]/60 dark:text-stone-400 mt-0.5">
                                      {item.instructions}
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-[#191919]/80 dark:text-stone-300">
                                  {item.dosage} · {item.frequency}
                                </td>
                                <td className="py-3 px-4 text-[#191919]/80 dark:text-stone-300">
                                  {item.duration}
                                </td>
                                <td className="py-3 px-5 text-right font-mono tabular-nums font-medium">
                                  {item.quantityDispensed} / {item.quantityPrescribed}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-6 space-y-5">
                <div>
                  <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                    Personal Profile
                  </h1>
                  <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                    Update permitted contact details. Legal identity and clinical profile fields are
                    protected and managed by authorized clinic personnel.
                  </p>
                </div>

                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 text-sm space-y-2">
                  <p>
                    <span className="text-[#191919]/55 dark:text-stone-400">Legal Name:</span>{' '}
                    <span className="font-semibold text-[#191919] dark:text-stone-100">
                      {patient?.legalName}
                    </span>
                  </p>
                  <p className="font-mono text-xs text-[#8c003b] dark:text-[#ffc712] font-medium">
                    Patient #: {patient?.patientNumber} · Campus ID: {patient?.campusId}
                  </p>
                  <p className="text-xs text-[#191919]/65 dark:text-stone-400 leading-relaxed">
                    DOB: {patient?.dateOfBirth} · Gender: {patient?.gender} · Blood Group:{' '}
                    {patient?.bloodGroup || 'Not recorded'} · Allergies:{' '}
                    {patient?.allergies || 'None recorded'}
                  </p>
                </div>

                <form
                  onSubmit={handleUpdateProfile}
                  className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-4"
                >
                  <div>
                    <label
                      htmlFor="prof-pref"
                      className="block text-sm font-medium text-[#191919] dark:text-stone-200"
                    >
                      Preferred Name
                    </label>
                    <input
                      id="prof-pref"
                      type="text"
                      value={preferredName}
                      onChange={(e) => setPreferredName(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prof-phone"
                      className="block text-sm font-medium text-[#191919] dark:text-stone-200"
                    >
                      Ghanaian Mobile Number
                    </label>
                    <input
                      id="prof-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prof-addr"
                      className="block text-sm font-medium text-[#191919] dark:text-stone-200"
                    >
                      Hall / Residential Address
                    </label>
                    <input
                      id="prof-addr"
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prof-em-name"
                      className="block text-sm font-medium text-[#191919] dark:text-stone-200"
                    >
                      Emergency Contact Name
                    </label>
                    <input
                      id="prof-em-name"
                      type="text"
                      required
                      value={emergencyContactName}
                      onChange={(e) => setEmergencyContactName(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prof-em-phone"
                      className="block text-sm font-medium text-[#191919] dark:text-stone-200"
                    >
                      Emergency Contact Phone
                    </label>
                    <input
                      id="prof-em-phone"
                      type="tel"
                      required
                      value={emergencyContactPhone}
                      onChange={(e) => setEmergencyContactPhone(e.target.value)}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={profileBusy}
                      className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 shadow-xs"
                    >
                      {profileBusy ? 'Saving...' : 'Save Contact Information'}
                    </button>
                  </div>
                </form>
              </div>

              <div className="lg:col-span-6 space-y-5">
                <div>
                  <h2 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                    SMS Notification Log
                  </h2>
                  <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                    Delivery log for appointment confirmations, check-in queue notices, and pharmacy
                    collection updates. Confidential diagnosis details are never sent via SMS.
                  </p>
                </div>

                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] divide-y divide-[#191919]/8 dark:divide-stone-800 overflow-hidden">
                  {smsLogs.length === 0 ? (
                    <p className="p-5 text-sm text-[#191919]/60 dark:text-stone-400">
                      No SMS notifications recorded.
                    </p>
                  ) : (
                    smsLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-4 sm:p-5 space-y-1 hover:bg-[#8c003b]/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <p className="text-xs font-mono text-[#191919]/60 dark:text-stone-400 tabular-nums">
                          {formatStatusLabel(log.messageType)} · {log.phoneNumber} ·{' '}
                          <span className={statusTextClass(log.deliveryStatus)}>
                            {log.deliveryStatus}
                          </span>{' '}
                          ({log.provider})
                        </p>
                        <p className="text-sm text-[#191919] dark:text-stone-200 leading-relaxed">
                          {log.messageContent}
                        </p>
                        <p className="text-xs font-mono text-[#191919]/45 dark:text-stone-500">
                          {formatDateTime(log.createdAt)}
                          {log.providerReference ? ` · Ref: ${log.providerReference}` : ''}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Appointment"
        description={`Confirm cancellation of appointment ${cancelTarget?.appointmentNumber} scheduled for ${cancelTarget?.appointmentDate} at ${cancelTarget?.startTime}.`}
        confirmLabel="Cancel Appointment"
        cancelLabel="Keep Appointment"
        busy={cancelBusy}
        onConfirm={handleCancelAppointment}
        onCancel={() => setCancelTarget(null)}
      />

      <PrintableSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
    </WorkspaceLayout>
  );
}
