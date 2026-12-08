import { useEffect, useState, useCallback } from 'react';
import { Printer } from 'lucide-react';
import { WorkspaceLayout } from '../components/WorkspaceLayout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DashboardSkeleton } from '../components/ShimmerSkeleton';
import { PrintableSlipData, PrintableSlipModal } from '../components/PrintableSlipModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useClinicSync } from '../hooks/useClinicSync';
import { api, extractApiError } from '../services/api';
import {
  AppointmentRecord,
  DoctorSummary,
  PatientRecord,
  SMSLogRecord,
  formatDateTime,
  formatStatusLabel,
} from '../types/ccis';

interface DuplicateCandidate {
  id: string;
  patientNumber: string;
  legalName: string;
  dateOfBirth: string;
  campusId: string;
  normalizedPhone: string;
  category: string;
}

function queueStatusClass(status: string): string {
  switch (status) {
    case 'COMPLETED':
      return 'text-emerald-700 dark:text-emerald-400 font-semibold';
    case 'CHECKED_IN':
    case 'IN_CONSULTATION':
      return 'text-[#8c003b] dark:text-[#ffc712] font-semibold';
    case 'CANCELLED':
      return 'text-[#191919]/45 dark:text-stone-500 font-medium';
    default:
      return 'text-[#191919]/80 dark:text-stone-300 font-medium';
  }
}

const INPUT_CLASS =
  'mt-1 w-full px-3 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none transition-colors';

export function ReceptionDashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('queue');
  const [printSlip, setPrintSlip] = useState<PrintableSlipData | null>(null);
  const [queueDate, setQueueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [queue, setQueue] = useState<AppointmentRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorSummary[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [smsLogs, setSmsLogs] = useState<SMSLogRecord[]>([]);
  const [smsProviderMode, setSmsProviderMode] = useState('MOCK');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Patient search
  const [searchQuery, setSearchQuery] = useState('');
  const [aptSearch, setAptSearch] = useState('');
  const [aptStatusFilter, setAptStatusFilter] = useState('ALL');

  // Walk-in registration & duplicate screening
  const [regForm, setRegForm] = useState({
    legalName: '',
    preferredName: '',
    dateOfBirth: '',
    gender: 'Female' as 'Male' | 'Female' | 'Other' | 'Prefer not to say',
    phone: '',
    address: '',
    campusId: '',
    category: 'STUDENT' as 'STUDENT' | 'STAFF',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateCandidate[]>([]);
  const [requiresDupConfirm, setRequiresDupConfirm] = useState(false);
  const [regBusy, setRegBusy] = useState(false);

  // Quick appointment booking section for existing patient
  const [bookForm, setBookForm] = useState({
    patientId: '',
    doctorId: '',
    appointmentDate: new Date().toISOString().slice(0, 10),
    startTime: '10:00',
    endTime: '10:30',
    appointmentType: 'WALK_IN' as 'SCHEDULED' | 'WALK_IN' | 'FOLLOW_UP',
    reason: '',
    autoCheckIn: true,
  });
  const [bookBusy, setBookBusy] = useState(false);

  // Cancel confirmation
  const [cancelTarget, setCancelTarget] = useState<AppointmentRecord | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);

  // Manual SMS form
  const [smsForm, setSmsForm] = useState({
    patientId: '',
    phoneNumber: '',
    messageContent: '',
  });
  const [smsBusy, setSmsBusy] = useState(false);

  const loadCoreData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [queueRes, aptRes, docRes, ptRes, smsRes] = await Promise.all([
          api.get<{ queue: AppointmentRecord[] }>('/queue/today', {
            params: { date: queueDate },
          }),
          api.get<{ appointments: AppointmentRecord[] }>('/appointments', {
            params: {
              status: aptStatusFilter !== 'ALL' ? aptStatusFilter : undefined,
              search: aptSearch || undefined,
            },
          }),
          api.get<{ doctors: DoctorSummary[] }>('/auth/doctors'),
          api.get<{ patients: PatientRecord[] }>('/patients/search', {
            params: { q: searchQuery },
          }),
          api.get<{ smsLogs: SMSLogRecord[]; providerMode: string }>('/notifications/sms'),
        ]);
        setQueue(queueRes.data.queue);
        setAppointments(aptRes.data.appointments);
        setDoctors(docRes.data.doctors);
        setPatients(ptRes.data.patients);
        setSmsLogs(smsRes.data.smsLogs);
        setSmsProviderMode(smsRes.data.providerMode);
        if (docRes.data.doctors.length > 0 && !bookForm.doctorId) {
          setBookForm((prev) => ({ ...prev, doctorId: docRes.data.doctors[0].id }));
        }
      } catch (err) {
        if (!silent) setError(extractApiError(err, 'Failed to load reception data.'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [queueDate, aptStatusFilter, aptSearch, searchQuery, bookForm.doctorId]
  );

  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  useClinicSync({
    currentRole: user?.role,
    onRefresh: () => loadCoreData(true),
    onEvent: (event) => {
      toast.info(event.summary, 'Live Clinic Update');
    },
  });

  const openFrontDeskSlip = (apt: AppointmentRecord) => {
    setPrintSlip({
      documentType: 'Front-Desk Check-In & Queue Slip',
      referenceNumber: apt.appointmentNumber,
      issuedAt: formatDateTime(apt.checkedInAt || apt.createdAt),
      fields: [
        { label: 'Patient Legal Name', value: apt.patient?.legalName || 'Registered Patient' },
        { label: 'Patient Number', value: apt.patient?.patientNumber || '—', mono: true },
        { label: 'USTED Campus ID', value: apt.patient?.campusId || '—', mono: true },
        { label: 'Assigned Clinician', value: apt.doctor?.fullName || 'Campus Medical Officer' },
        { label: 'Appointment Date & Slot', value: `${apt.appointmentDate} · ${apt.startTime}`, mono: true },
        {
          label: 'Queue Ticket',
          value: apt.queuePosition ? `Queue #${apt.queuePosition}` : 'Pending Check-In',
          mono: true,
        },
        { label: 'Visit Type', value: formatStatusLabel(apt.appointmentType) },
        { label: 'Status', value: formatStatusLabel(apt.status) },
      ],
      itemsHeading: 'Presenting Reason',
      items: [{ primary: apt.reason || 'Outpatient consultation' }],
      footerNote:
        'Issued by USTED Health Services Reception Desk. Please retain this slip while waiting to be summoned.',
    });
  };

  const handleCheckIn = async (apt: AppointmentRecord) => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.patch<{
        appointment: AppointmentRecord;
        smsNotification?: SMSLogRecord;
      }>(`/appointments/${apt.id}/check-in`);
      const msg = `${apt.patient?.legalName} checked in (Queue #${res.data.appointment.queuePosition}). Patient is now visible on ${apt.doctor?.fullName}'s queue. SMS: ${res.data.smsNotification?.deliveryStatus || 'Logged'}.`;
      setNotice(msg);
      toast.success(msg, `Queue #${res.data.appointment.queuePosition}`);
      await loadCoreData(true);
    } catch (err) {
      const msg = extractApiError(err, 'Unable to check in patient.');
      setError(msg);
      toast.error(msg, 'Check-in failed');
    }
  };

  const handleCancelConfirm = async () => {
    if (!cancelTarget) return;
    setCancelBusy(true);
    try {
      await api.patch(`/appointments/${cancelTarget.id}/cancel`, {
        reason: 'Cancelled by Front Desk Officer',
      });
      const msg = `Appointment ${cancelTarget.appointmentNumber} cancelled.`;
      setNotice(msg);
      toast.info(msg, 'Cancelled');
      setCancelTarget(null);
      await loadCoreData(true);
    } catch (err) {
      const msg = extractApiError(err, 'Unable to cancel appointment.');
      setError(msg);
      toast.error(msg, 'Cancellation failed');
    } finally {
      setCancelBusy(false);
    }
  };

  const handleScreenDuplicates = async () => {
    setError(null);
    try {
      const res = await api.post<{
        hasPotentialDuplicates: boolean;
        matches: DuplicateCandidate[];
      }>('/patients/check-duplicates', {
        legalName: regForm.legalName,
        campusId: regForm.campusId,
        phone: regForm.phone,
        dateOfBirth: regForm.dateOfBirth,
      });
      setDuplicateMatches(res.data.matches);
      if (!res.data.hasPotentialDuplicates) {
        const msg = 'Duplicate screening complete: no matching patient records found.';
        setNotice(msg);
        toast.success(msg, 'Clear to register');
      } else {
        const msg = `Duplicate screening found ${res.data.matches.length} potential match(es). Review before creating a new file.`;
        setNotice(msg);
        toast.info(msg, 'Potential duplicates found');
      }
    } catch (err) {
      const msg = extractApiError(err, 'Duplicate screening failed.');
      setError(msg);
      toast.error(msg);
    }
  };

  const handleRegisterWalkIn = async (confirmNoDuplicate = false) => {
    setRegBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ patient: PatientRecord }>('/patients', {
        ...regForm,
        confirmNoDuplicate,
      });
      setDuplicateMatches([]);
      setRequiresDupConfirm(false);
      const msg = `Registered patient ${res.data.patient.legalName} (${res.data.patient.patientNumber}). Ready for appointment booking.`;
      setNotice(msg);
      toast.success(msg, 'Patient registered');
      setBookForm((prev) => ({ ...prev, patientId: res.data.patient.id }));
      setRegForm({
        legalName: '',
        preferredName: '',
        dateOfBirth: '',
        gender: 'Female',
        phone: '',
        address: '',
        campusId: '',
        category: 'STUDENT',
        emergencyContactName: '',
        emergencyContactPhone: '',
      });
      await loadCoreData(true);
      setActiveTab('appointments');
    } catch (err: unknown) {
      const axiosData = (
        err as {
          response?: {
            data?: {
              error?: string;
              requiresConfirmation?: boolean;
              possibleDuplicates?: DuplicateCandidate[];
            };
          };
        }
      )?.response?.data;
      if (axiosData?.possibleDuplicates) {
        setDuplicateMatches(axiosData.possibleDuplicates);
      }
      if (axiosData?.requiresConfirmation) {
        setRequiresDupConfirm(true);
      }
      const msg = extractApiError(err, 'Patient registration failed.');
      setError(msg);
      toast.error(msg, 'Registration error');
    } finally {
      setRegBusy(false);
    }
  };

  const handleBookForPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ appointment: AppointmentRecord }>('/appointments', bookForm);
      const msg = `Scheduled ${res.data.appointment.appointmentNumber} (${formatStatusLabel(res.data.appointment.status)}).`;
      setNotice(msg);
      toast.success(msg, 'Visit created');
      setBookForm((prev) => ({ ...prev, reason: '' }));
      await loadCoreData(true);
      setActiveTab('queue');
    } catch (err) {
      const msg = extractApiError(err, 'Failed to book appointment.');
      setError(msg);
      toast.error(msg, 'Booking failed');
    } finally {
      setBookBusy(false);
    }
  };

  const handleSendManualSms = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmsBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ smsLog: SMSLogRecord }>('/notifications/sms', {
        patientId: smsForm.patientId || undefined,
        phoneNumber: smsForm.phoneNumber,
        messageType: 'MANUAL_NOTICE',
        messageContent: smsForm.messageContent,
      });
      const msg = `SMS processed via ${res.data.smsLog.provider} — Status: ${res.data.smsLog.deliveryStatus} (${res.data.smsLog.phoneNumber}).`;
      setNotice(msg);
      toast.success(msg, 'SMS dispatched');
      setSmsForm({ patientId: '', phoneNumber: '', messageContent: '' });
      await loadCoreData(true);
    } catch (err) {
      const msg = extractApiError(err, 'Unable to send SMS.');
      setError(msg);
      toast.error(msg, 'SMS failed');
    } finally {
      setSmsBusy(false);
    }
  };

  const checkedInCount = queue.filter((q) => q.status === 'CHECKED_IN').length;
  const inConsultCount = queue.filter((q) => q.status === 'IN_CONSULTATION').length;
  const bookedTodayCount = queue.filter((q) => q.status === 'BOOKED').length;

  return (
    <WorkspaceLayout
      workspaceTitle="Reception & Queueing"
      activeTab={activeTab}
      onSelectTab={(id) => {
        setActiveTab(id);
        setError(null);
      }}
      navItems={[
        { id: 'queue', label: 'Live Clinic Queue', count: checkedInCount + inConsultCount },
        { id: 'register', label: 'Register Walk-In' },
        { id: 'search', label: 'Patient Search', count: patients.length },
        { id: 'appointments', label: 'Appointments', count: appointments.length },
        { id: 'sms', label: 'SMS Notifications', count: smsLogs.length },
      ]}
      topAction={
        <button
          type="button"
          onClick={() => {
            void loadCoreData(true);
            toast.info('Live queue refreshed.');
          }}
          className="px-4 py-2 rounded-md text-xs font-semibold text-[#191919] dark:text-stone-100 bg-white dark:bg-stone-800 border border-[#191919]/20 dark:border-stone-700 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors whitespace-nowrap"
        >
          Refresh Queue
        </button>
      }
      quickActions={[
        {
          id: 'refresh-queue',
          label: 'Refresh Live Clinic Queue',
          hint: 'Sync',
          onSelect: () => {
            void loadCoreData(true);
            toast.info('Live queue refreshed.');
          },
        },
        {
          id: 'register-walkin',
          label: 'Register New Walk-In Patient',
          hint: 'New file',
          onSelect: () => setActiveTab('register'),
        },
        {
          id: 'book-visit',
          label: 'Schedule Appointment / Walk-In Visit',
          hint: 'Booking',
          onSelect: () => setActiveTab('appointments'),
        },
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
        <DashboardSkeleton kpiCount={4} rows={5} />
      ) : (
        <>
          {activeTab === 'queue' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                    Live Daily Clinic Queue
                  </h1>
                  <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                    Auto-refreshes every 10 seconds. Checking in a patient routes them directly to
                    their assigned clinician queue.
                  </p>
                </div>
                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <label
                    htmlFor="queue-date"
                    className="text-xs font-medium text-[#191919]/65 dark:text-stone-400 whitespace-nowrap"
                  >
                    Queue Date
                  </label>
                  <input
                    id="queue-date"
                    type="date"
                    value={queueDate}
                    onChange={(e) => setQueueDate(e.target.value)}
                    className="flex-1 sm:flex-none px-3.5 py-2 sm:py-1.5 text-sm font-mono rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/35 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">
                    Booked (Awaiting Arrival)
                  </p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#191919] dark:text-stone-50">
                    {bookedTodayCount}
                  </p>
                </div>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/35 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">
                    Checked In (Waiting)
                  </p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#8c003b] dark:text-[#ffc712]">
                    {checkedInCount}
                  </p>
                </div>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/35 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">
                    In Consultation
                  </p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#191919] dark:text-stone-50">
                    {inConsultCount}
                  </p>
                </div>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/35 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">
                    Total Daily Visits
                  </p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#191919] dark:text-stone-50">
                    {queue.length}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                        <th className="py-3 px-5 font-semibold">Queue #</th>
                        <th className="py-3 px-4 font-semibold">Patient</th>
                        <th className="py-3 px-4 font-semibold">Type & Slot</th>
                        <th className="py-3 px-4 font-semibold">Check-In Time</th>
                        <th className="py-3 px-4 font-semibold">Assigned Clinician</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                        <th className="py-3 px-5 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                      {queue.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 px-4 text-center text-sm text-[#191919]/55 dark:text-stone-400">
                            No appointments scheduled for {queueDate}.
                          </td>
                        </tr>
                      ) : (
                        queue.map((item) => (
                          <tr
                            key={item.id}
                            className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                          >
                            <td className="py-3.5 px-5 font-mono font-semibold tabular-nums text-[#191919] dark:text-stone-100">
                              {item.queuePosition ? `#${item.queuePosition}` : '—'}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-[#191919] dark:text-stone-100">
                                {item.patient?.legalName}
                              </p>
                              <p className="text-xs font-mono text-[#191919]/55 dark:text-stone-400">
                                {item.patient?.patientNumber} · {item.patient?.campusId}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs tabular-nums whitespace-nowrap text-[#191919]/80 dark:text-stone-300">
                              {formatStatusLabel(item.appointmentType)} · {item.startTime}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs tabular-nums whitespace-nowrap text-[#191919]/70 dark:text-stone-400">
                              {item.checkedInAt ? formatDateTime(item.checkedInAt) : 'Not checked in'}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap font-medium text-[#191919] dark:text-stone-100">
                              {item.doctor?.fullName}
                            </td>
                            <td className={`py-3.5 px-4 text-xs whitespace-nowrap ${queueStatusClass(item.status)}`}>
                              {formatStatusLabel(item.status)}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-3">
                              {item.status === 'BOOKED' && (
                                <button
                                  type="button"
                                  onClick={() => void handleCheckIn(item)}
                                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors shadow-xs"
                                >
                                  Check In
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openFrontDeskSlip(item)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                Slip
                              </button>
                              {['BOOKED', 'CHECKED_IN'].includes(item.status) && (
                                <button
                                  type="button"
                                  onClick={() => setCancelTarget(item)}
                                  className="text-xs font-medium text-[#191919]/75 dark:text-stone-300 underline hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors"
                                >
                                  Cancel
                                </button>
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

          {activeTab === 'register' && (
            <div className="max-w-4xl space-y-6">
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  Walk-In Patient Registration & Duplicate Screening
                </h1>
                <p className="mt-1 text-sm text-[#191919]/65">
                  Run duplicate screening before registering a new patient. Potential matches are
                  flagged for manual review and are never merged automatically.
                </p>
              </div>

              {duplicateMatches.length > 0 && (
                <div className="rounded-xl border border-amber-700/35 p-5 bg-amber-50/70 space-y-3">
                  <p className="text-sm font-semibold text-amber-950">
                    Potential Existing Patient Match(es) Found ({duplicateMatches.length})
                  </p>
                  <div className="divide-y divide-amber-900/12 text-xs">
                    {duplicateMatches.map((m) => (
                      <div key={m.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[#191919]">
                          <span className="font-semibold">{m.legalName}</span> ·{' '}
                          <span className="font-mono">{m.patientNumber}</span> · Campus ID:{' '}
                          <span className="font-mono">{m.campusId}</span> · Phone:{' '}
                          <span className="font-mono">{m.normalizedPhone}</span> · DOB: {m.dateOfBirth}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setBookForm((prev) => ({ ...prev, patientId: m.id }));
                            setActiveTab('appointments');
                          }}
                          className="text-xs font-semibold text-[#8c003b] underline whitespace-nowrap"
                        >
                          Use Existing Record
                        </button>
                      </div>
                    ))}
                  </div>
                  {requiresDupConfirm && (
                    <button
                      type="button"
                      disabled={regBusy}
                      onClick={() => void handleRegisterWalkIn(true)}
                      className="px-4 py-2 rounded-md text-xs font-semibold text-white bg-[#191919] hover:bg-[#8c003b] transition-colors"
                    >
                      Confirm Distinct Individual & Register New Patient
                    </button>
                  )}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleRegisterWalkIn(false);
                }}
                className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="w-name" className="block text-xs font-medium text-[#191919]/75 dark:text-stone-300">
                      Legal Full Name *
                    </label>
                    <input
                      id="w-name"
                      required
                      value={regForm.legalName}
                      onChange={(e) => setRegForm({ ...regForm, legalName: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="w-pref" className="block text-xs font-medium text-[#191919]/75 dark:text-stone-300">
                      Preferred Name
                    </label>
                    <input
                      id="w-pref"
                      value={regForm.preferredName}
                      onChange={(e) => setRegForm({ ...regForm, preferredName: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="w-campus" className="block text-xs font-medium text-[#191919]/75 dark:text-stone-300">
                      Campus ID *
                    </label>
                    <input
                      id="w-campus"
                      required
                      value={regForm.campusId}
                      onChange={(e) => setRegForm({ ...regForm, campusId: e.target.value })}
                      placeholder="USTED-52110402"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="w-cat" className="block text-xs font-medium text-[#191919]/75 dark:text-stone-300">
                      Patient Category *
                    </label>
                    <select
                      id="w-cat"
                      value={regForm.category}
                      onChange={(e) =>
                        setRegForm({ ...regForm, category: e.target.value as 'STUDENT' | 'STAFF' })
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="STUDENT">Student</option>
                      <option value="STAFF">Staff</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="w-dob" className="block text-xs font-medium text-[#191919]/75 dark:text-stone-300">
                      Date of Birth *
                    </label>
                    <input
                      id="w-dob"
                      type="date"
                      required
                      value={regForm.dateOfBirth}
                      onChange={(e) => setRegForm({ ...regForm, dateOfBirth: e.target.value })}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="w-gender" className="block text-xs font-medium text-[#191919]/75 dark:text-stone-300">
                      Gender *
                    </label>
                    <select
                      id="w-gender"
                      value={regForm.gender}
                      onChange={(e) =>
                        setRegForm({
                          ...regForm,
                          gender: e.target.value as 'Male' | 'Female' | 'Other' | 'Prefer not to say',
                        })
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                      <option value="Prefer not to say">Prefer not to say</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="w-phone" className="block text-xs font-medium text-[#191919]/75 dark:text-stone-300">
                      Ghanaian Phone Number *
                    </label>
                    <input
                      id="w-phone"
                      required
                      value={regForm.phone}
                      onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                      placeholder="0241234567"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="w-addr" className="block text-xs font-medium text-[#191919]/75 dark:text-stone-300">
                      Hall / Residential Address *
                    </label>
                    <input
                      id="w-addr"
                      required
                      value={regForm.address}
                      onChange={(e) => setRegForm({ ...regForm, address: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="w-em-name" className="block text-xs font-medium text-[#191919]/75 dark:text-stone-300">
                      Emergency Contact Name *
                    </label>
                    <input
                      id="w-em-name"
                      required
                      value={regForm.emergencyContactName}
                      onChange={(e) =>
                        setRegForm({ ...regForm, emergencyContactName: e.target.value })
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="w-em-phone" className="block text-xs font-medium text-[#191919]/75 dark:text-stone-300">
                      Emergency Contact Phone *
                    </label>
                    <input
                      id="w-em-phone"
                      required
                      value={regForm.emergencyContactPhone}
                      onChange={(e) =>
                        setRegForm({ ...regForm, emergencyContactPhone: e.target.value })
                      }
                      placeholder="0201234567"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-[#191919]/10 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => void handleScreenDuplicates()}
                    className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-md text-sm font-medium border border-[#191919]/25 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors"
                  >
                    Screen for Duplicates
                  </button>
                  <button
                    type="submit"
                    disabled={regBusy}
                    className="w-full sm:w-auto px-6 py-2.5 sm:py-2 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 shadow-xs"
                  >
                    {regBusy ? 'Registering...' : 'Register Patient'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'search' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  Patient Directory Search
                </h1>
                <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                  Search by legal name, Campus ID, phone number, or CCIS patient number.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, USTED Campus ID, 024..., or CCIS-PT-..."
                  className="w-full sm:flex-1 px-3.5 py-2.5 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void loadCoreData(false)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors shadow-xs"
                >
                  Search
                </button>
              </div>

              <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                        <th className="py-3 px-5 font-semibold">Patient #</th>
                        <th className="py-3 px-4 font-semibold">Legal Name</th>
                        <th className="py-3 px-4 font-semibold">Campus ID</th>
                        <th className="py-3 px-4 font-semibold">Category</th>
                        <th className="py-3 px-4 font-semibold">Normalized Phone</th>
                        <th className="py-3 px-5 font-semibold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                      {patients.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-7 px-4 text-center text-[#191919]/55 dark:text-stone-400">
                            No patients match your search query.
                          </td>
                        </tr>
                      ) : (
                        patients.map((pt) => (
                          <tr key={pt.id} className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors">
                            <td className="py-3.5 px-5 font-mono text-xs text-[#191919]/75 dark:text-stone-300">
                              {pt.patientNumber}
                            </td>
                            <td className="py-3.5 px-4 font-medium text-[#191919] dark:text-stone-100">{pt.legalName}</td>
                            <td className="py-3.5 px-4 font-mono text-xs dark:text-stone-300">{pt.campusId}</td>
                            <td className="py-3.5 px-4 text-xs text-[#191919]/75 dark:text-stone-300">{pt.category}</td>
                            <td className="py-3.5 px-4 font-mono text-xs dark:text-stone-300">{pt.normalizedPhone}</td>
                            <td className="py-3.5 px-5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setBookForm((prev) => ({ ...prev, patientId: pt.id }));
                                  setActiveTab('appointments');
                                }}
                                className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline whitespace-nowrap"
                              >
                                Schedule / Check-In
                              </button>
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

          {activeTab === 'appointments' && (
            <div className="space-y-8">
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  Appointment Management & Walk-In Booking
                </h1>
              </div>

              {/* Book or Walk-in Check-in Form */}
              <form
                onSubmit={handleBookForPatient}
                className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-5"
              >
                <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                  Create Appointment / Walk-In Visit
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="rec-pt" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Patient *
                    </label>
                    <select
                      id="rec-pt"
                      required
                      value={bookForm.patientId}
                      onChange={(e) => setBookForm({ ...bookForm, patientId: e.target.value })}
                      className={INPUT_CLASS}
                    >
                      <option value="">Select a registered patient</option>
                      {patients.map((pt) => (
                        <option key={pt.id} value={pt.id}>
                          {pt.legalName} ({pt.patientNumber})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rec-doc" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Assigned Doctor *
                    </label>
                    <select
                      id="rec-doc"
                      required
                      value={bookForm.doctorId}
                      onChange={(e) => setBookForm({ ...bookForm, doctorId: e.target.value })}
                      className={INPUT_CLASS}
                    >
                      {doctors.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {doc.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rec-type" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Visit Type
                    </label>
                    <select
                      id="rec-type"
                      value={bookForm.appointmentType}
                      onChange={(e) =>
                        setBookForm({
                          ...bookForm,
                          appointmentType: e.target.value as 'SCHEDULED' | 'WALK_IN' | 'FOLLOW_UP',
                        })
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="WALK_IN">Walk-In</option>
                      <option value="SCHEDULED">Scheduled</option>
                      <option value="FOLLOW_UP">Follow-Up</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rec-date" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Date
                    </label>
                    <input
                      id="rec-date"
                      type="date"
                      required
                      value={bookForm.appointmentDate}
                      onChange={(e) => setBookForm({ ...bookForm, appointmentDate: e.target.value })}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="rec-start" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Start Time
                    </label>
                    <input
                      id="rec-start"
                      type="time"
                      required
                      value={bookForm.startTime}
                      onChange={(e) => setBookForm({ ...bookForm, startTime: e.target.value })}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="rec-end" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      End Time
                    </label>
                    <input
                      id="rec-end"
                      type="time"
                      required
                      value={bookForm.endTime}
                      onChange={(e) => setBookForm({ ...bookForm, endTime: e.target.value })}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="rec-reason" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                    Reason for Visit *
                  </label>
                  <input
                    id="rec-reason"
                    required
                    minLength={4}
                    value={bookForm.reason}
                    onChange={(e) => setBookForm({ ...bookForm, reason: e.target.value })}
                    placeholder="Presenting complaint or reason for visit"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-[#191919]/8 dark:border-stone-800">
                  <label className="inline-flex items-center gap-2 text-sm text-[#191919]/85 dark:text-stone-200">
                    <input
                      type="checkbox"
                      checked={bookForm.autoCheckIn}
                      onChange={(e) => setBookForm({ ...bookForm, autoCheckIn: e.target.checked })}
                      className="accent-[#8c003b]"
                    />
                    Check patient into live waiting queue immediately
                  </label>
                  <button
                    type="submit"
                    disabled={bookBusy}
                    className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 shadow-xs"
                  >
                    {bookBusy ? 'Saving...' : 'Save Appointment'}
                  </button>
                </div>
              </form>

              {/* All Appointments Table */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <input
                    type="search"
                    value={aptSearch}
                    onChange={(e) => setAptSearch(e.target.value)}
                    placeholder="Filter by appointment #, patient name, or Campus ID..."
                    className="w-full sm:flex-1 px-3.5 py-2.5 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                  />
                  <select
                    value={aptStatusFilter}
                    onChange={(e) => setAptStatusFilter(e.target.value)}
                    className="w-full sm:w-auto px-3.5 py-2.5 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="BOOKED">Booked</option>
                    <option value="CHECKED_IN">Checked In</option>
                    <option value="IN_CONSULTATION">In Consultation</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </div>

                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                          <th className="py-3 px-5 font-semibold">Appointment #</th>
                          <th className="py-3 px-4 font-semibold">Patient</th>
                          <th className="py-3 px-4 font-semibold">Date & Time</th>
                          <th className="py-3 px-4 font-semibold">Doctor</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-5 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                        {appointments.map((apt) => (
                          <tr key={apt.id} className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors">
                            <td className="py-3.5 px-5 font-mono text-xs text-[#191919]/80 dark:text-stone-300">
                              {apt.appointmentNumber}
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="font-medium text-[#191919] dark:text-stone-100">
                                {apt.patient?.legalName}
                              </span>
                              <span className="block text-xs font-mono text-[#191919]/55 dark:text-stone-400">
                                {apt.patient?.patientNumber}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs whitespace-nowrap dark:text-stone-300">
                              {apt.appointmentDate} · {apt.startTime}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap dark:text-stone-200">{apt.doctor?.fullName}</td>
                            <td className={`py-3.5 px-4 text-xs whitespace-nowrap ${queueStatusClass(apt.status)}`}>
                              {formatStatusLabel(apt.status)}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-3">
                              {apt.status === 'BOOKED' && (
                                <button
                                  type="button"
                                  onClick={() => void handleCheckIn(apt)}
                                  className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline"
                                >
                                  Check In
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openFrontDeskSlip(apt)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                Slip
                              </button>
                              {['BOOKED', 'CHECKED_IN'].includes(apt.status) && (
                                <button
                                  type="button"
                                  onClick={() => setCancelTarget(apt)}
                                  className="text-xs text-[#191919]/75 dark:text-stone-300 underline hover:text-[#8c003b] dark:hover:text-[#ffc712]"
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
              </div>
            </div>
          )}

          {activeTab === 'sms' && (
            <div className="space-y-8">
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  SMS Notifications & Log
                </h1>
                <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                  Delivery log for appointment confirmations, check-in notices, and clinic reminders
                  ({smsProviderMode} mode).
                </p>
              </div>

              <form
                onSubmit={handleSendManualSms}
                className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 max-w-2xl space-y-4"
              >
                <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                  Send Appointment / Clinic Notice to Student or Staff
                </h2>
                <div>
                  <label htmlFor="sms-patient" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                    Quick Select Registered Patient (Optional)
                  </label>
                  <select
                    id="sms-patient"
                    value={smsForm.patientId}
                    onChange={(e) => {
                      const pt = patients.find((p) => p.id === e.target.value);
                      setSmsForm((prev) => ({
                        ...prev,
                        patientId: e.target.value,
                        phoneNumber: pt ? pt.normalizedPhone || pt.phone : prev.phoneNumber,
                      }));
                    }}
                    className={INPUT_CLASS}
                  >
                    <option value="">-- Enter phone manually or choose patient --</option>
                    {patients.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.legalName} ({pt.patientNumber} · {pt.normalizedPhone})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="sms-phone" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                    Recipient Ghanaian Phone Number *
                  </label>
                  <input
                    id="sms-phone"
                    required
                    value={smsForm.phoneNumber}
                    onChange={(e) => setSmsForm({ ...smsForm, phoneNumber: e.target.value })}
                    placeholder="0241234567 or +233241234567"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="sms-msg" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                    Non-Confidential Reminder Message *
                  </label>
                  <textarea
                    id="sms-msg"
                    rows={2}
                    required
                    value={smsForm.messageContent}
                    onChange={(e) => setSmsForm({ ...smsForm, messageContent: e.target.value })}
                    placeholder="Reminder: Please arrive 10 minutes before your USTED Health Services appointment."
                    className={INPUT_CLASS}
                  />
                </div>
                <button
                  type="submit"
                  disabled={smsBusy}
                  className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 shadow-xs"
                >
                  {smsBusy ? 'Dispatching...' : 'Dispatch SMS'}
                </button>
              </form>

              <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                        <th className="py-3 px-5 font-semibold">Timestamp</th>
                        <th className="py-3 px-4 font-semibold">Recipient</th>
                        <th className="py-3 px-4 font-semibold">Event Type</th>
                        <th className="py-3 px-4 font-semibold">Message</th>
                        <th className="py-3 px-5 font-semibold">Provider & Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                      {smsLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors">
                          <td className="py-3.5 px-5 font-mono text-xs whitespace-nowrap text-[#191919]/75 dark:text-stone-300">
                            {formatDateTime(log.createdAt)}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs whitespace-nowrap dark:text-stone-300">
                            {log.phoneNumber}
                          </td>
                          <td className="py-3.5 px-4 text-xs whitespace-nowrap text-[#191919]/80 dark:text-stone-300">
                            {formatStatusLabel(log.messageType)}
                          </td>
                          <td className="py-3.5 px-4 text-xs max-w-md text-[#191919] dark:text-stone-200">
                            {log.messageContent}
                          </td>
                          <td className="py-3.5 px-5 font-mono text-xs whitespace-nowrap">
                            <span className="text-[#191919]/65 dark:text-stone-400">{log.provider} · </span>
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{log.deliveryStatus}</span>
                            {log.errorMessage && (
                              <span className="block text-[#8c003b] dark:text-rose-400">{log.errorMessage}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Clinic Appointment"
        description={`Confirm cancellation of ${cancelTarget?.appointmentNumber} for ${cancelTarget?.patient?.legalName}.`}
        confirmLabel="Cancel Appointment"
        busy={cancelBusy}
        onConfirm={handleCancelConfirm}
        onCancel={() => setCancelTarget(null)}
      />

      <PrintableSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
    </WorkspaceLayout>
  );
}
