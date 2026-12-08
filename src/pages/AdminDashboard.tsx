import { useEffect, useState, useCallback } from 'react';
import { Download } from 'lucide-react';
import { motion } from 'motion/react';
import { WorkspaceLayout, WorkspaceQuickAction } from '../components/WorkspaceLayout';
import { DashboardSkeleton } from '../components/ShimmerSkeleton';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useClinicSync } from '../hooks/useClinicSync';
import { api, extractApiError } from '../services/api';
import { downloadCsv } from '../utils/exportCsv';
import {
  AuditLogRecord,
  ROLE_LABELS,
  SMSLogRecord,
  UserRole,
  formatDateTime,
  formatStatusLabel,
} from '../types/ccis';

interface AdminMetrics {
  totalUsers: number;
  totalPatients: number;
  todayAppointments: number;
  totalAppointments: number;
  totalConsultations: number;
  totalAmendments: number;
  pendingPrescriptions: number;
  fulfilledPrescriptions: number;
  lowStockCount: number;
  totalMedicines: number;
  totalSms: number;
}

interface AdminUserRow {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  staffId?: string | null;
  department?: string | null;
  specialization?: string | null;
  isActive: boolean;
  createdAt: string;
}

interface ClinicalStats {
  totalConsultations: number;
  finalizedConsultations: number;
  draftConsultations: number;
  totalAmendments: number;
  topDiagnoses: Array<{ code: string; description: string; count: number }>;
  consultationsByDoctor: Array<{ doctorName: string; count: number }>;
}

interface PharmacyStats {
  totalPrescriptions: number;
  prescriptionsByStatus: Record<string, number>;
  totalMedicines: number;
  lowStockCount: number;
  totalDispensingEvents: number;
  totalUnitsDispensed: number;
}

interface ChartFocusDetail {
  section: 'clinical' | 'pharmacy';
  label: string;
  metric: string;
  share: string;
}

const INPUT_CLASS =
  'mt-1 w-full px-3 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none transition-colors';

function rxBarColor(status: string): string {
  switch (status) {
    case 'FULFILLED':
      return 'bg-emerald-600 dark:bg-emerald-500';
    case 'PARTIALLY_DISPENSED':
    case 'PENDING_BACKORDER':
      return 'bg-amber-500 dark:bg-amber-400';
    default:
      return 'bg-[#8c003b] dark:bg-[#ffc712]';
  }
}

export function AdminDashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('overview');
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [smsMode, setSmsMode] = useState('MOCK');
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [auditFilter, setAuditFilter] = useState('ALL');
  const [clinicalStats, setClinicalStats] = useState<ClinicalStats | null>(null);
  const [pharmacyStats, setPharmacyStats] = useState<PharmacyStats | null>(null);
  const [smsLogs, setSmsLogs] = useState<SMSLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [chartFocus, setChartFocus] = useState<ChartFocusDetail | null>(null);

  // New user account form
  const [newUser, setNewUser] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'DOCTOR' as UserRole,
    staffId: '',
    department: '',
    specialization: '',
  });
  const [creatingUser, setCreatingUser] = useState(false);

  const loadAdminData = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const [dashRes, usersRes, auditRes, clinRes, pharmRes, smsRes] = await Promise.all([
          api.get<{ metrics: AdminMetrics; smsProviderMode: string }>('/admin/dashboard'),
          api.get<{ users: AdminUserRow[] }>('/admin/users'),
          api.get<{ logs: AuditLogRecord[] }>('/admin/audit-logs', {
            params: { entityType: auditFilter !== 'ALL' ? auditFilter : undefined },
          }),
          api.get<ClinicalStats>('/admin/clinical-statistics'),
          api.get<PharmacyStats>('/admin/pharmacy-statistics'),
          api.get<{ smsLogs: SMSLogRecord[] }>('/notifications/sms'),
        ]);
        setMetrics(dashRes.data.metrics);
        setSmsMode(dashRes.data.smsProviderMode);
        setUsers(usersRes.data.users);
        setAuditLogs(auditRes.data.logs);
        setClinicalStats(clinRes.data);
        setPharmacyStats(pharmRes.data);
        setSmsLogs(smsRes.data.smsLogs);
      } catch (err) {
        if (!silent) setError(extractApiError(err, 'Failed to load administration console.'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [auditFilter]
  );

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  useClinicSync({
    currentRole: user?.role,
    onRefresh: () => loadAdminData(true),
    onEvent: (event) => {
      toast.info(event.summary, 'Live Clinic Activity');
    },
  });

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ user: AdminUserRow }>('/admin/users', {
        ...newUser,
        staffId: newUser.staffId || undefined,
        department: newUser.department || undefined,
        specialization: newUser.specialization || undefined,
      });
      const msg = `Created ${ROLE_LABELS[res.data.user.role]} account for ${res.data.user.fullName}.`;
      setNotice(msg);
      toast.success(msg);
      setNewUser({
        fullName: '',
        email: '',
        password: '',
        role: 'DOCTOR',
        staffId: '',
        department: '',
        specialization: '',
      });
      await loadAdminData();
    } catch (err) {
      const msg = extractApiError(err, 'Unable to create user account.');
      setError(msg);
      toast.error(msg);
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleUserActive = async (target: AdminUserRow) => {
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/admin/users/${target.id}`, { isActive: !target.isActive });
      const msg = `${target.fullName} account ${target.isActive ? 'deactivated' : 'reactivated'}.`;
      setNotice(msg);
      toast.success(msg);
      await loadAdminData();
    } catch (err) {
      const msg = extractApiError(err, 'Unable to update user status.');
      setError(msg);
      toast.error(msg);
    }
  };

  const handleRoleChange = async (target: AdminUserRow, nextRole: UserRole) => {
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/admin/users/${target.id}`, { role: nextRole });
      const msg = `Updated ${target.fullName}'s system role to ${ROLE_LABELS[nextRole]}.`;
      setNotice(msg);
      toast.success(msg);
      await loadAdminData();
    } catch (err) {
      const msg = extractApiError(err, 'Unable to change user role.');
      setError(msg);
      toast.error(msg);
    }
  };

  const exportAuditCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `usted-audit-logs-${today}.csv`,
      ['Timestamp', 'Actor', 'Role', 'Action', 'Entity Type', 'Entity ID', 'Reason', 'Updated Values'],
      auditLogs.map((log) => [
        log.createdAt,
        log.user?.fullName || 'System',
        log.userRole,
        log.action,
        log.entityType,
        log.entityId,
        log.reason || '',
        log.updatedValues || '',
      ])
    );
    toast.success(`Exported ${auditLogs.length} audit log event(s) to CSV.`);
  };

  const exportSmsCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `usted-sms-gateway-logs-${today}.csv`,
      ['Timestamp', 'Recipient', 'Event Type', 'Message', 'Provider', 'Status', 'Reference'],
      smsLogs.map((log) => [
        log.createdAt,
        log.phoneNumber,
        log.messageType,
        log.messageContent,
        log.provider,
        log.deliveryStatus,
        log.providerReference || '',
      ])
    );
    toast.success(`Exported ${smsLogs.length} SMS gateway record(s) to CSV.`);
  };

  const maxDiagnosisCount = Math.max(
    1,
    ...(clinicalStats?.topDiagnoses.map((d) => d.count) || [1])
  );
  const totalDiagnosisCases = Math.max(
    1,
    clinicalStats?.topDiagnoses.reduce((sum, d) => sum + d.count, 0) || 1
  );
  const maxDoctorCount = Math.max(
    1,
    ...(clinicalStats?.consultationsByDoctor.map((d) => d.count) || [1])
  );
  const totalDoctorConsults = Math.max(
    1,
    clinicalStats?.consultationsByDoctor.reduce((sum, d) => sum + d.count, 0) || 1
  );
  const totalRxForBars = Math.max(1, pharmacyStats?.totalPrescriptions || 1);
  const fulfillmentRate = pharmacyStats?.totalPrescriptions
    ? Math.round(
        ((pharmacyStats.prescriptionsByStatus['FULFILLED'] || 0) /
          pharmacyStats.totalPrescriptions) *
          100
      )
    : 0;

  const quickActions: WorkspaceQuickAction[] = [
    {
      id: 'refresh-admin',
      label: 'Refresh system metrics & logs',
      hint: 'Sync',
      onSelect: () => {
        void loadAdminData();
        toast.info('System metrics refreshed.');
      },
    },
    {
      id: 'export-audit-csv',
      label: 'Export immutable audit logs (CSV)',
      hint: `${auditLogs.length} rows`,
      onSelect: exportAuditCsv,
    },
    {
      id: 'export-sms-csv',
      label: 'Export SMS gateway logs (CSV)',
      hint: `${smsLogs.length} rows`,
      onSelect: exportSmsCsv,
    },
  ];

  return (
    <WorkspaceLayout
      workspaceTitle="Administration"
      activeTab={activeTab}
      onSelectTab={(id) => {
        setActiveTab(id);
        setError(null);
      }}
      navItems={[
        { id: 'overview', label: 'System Overview' },
        { id: 'users', label: 'User Management', count: users.length },
        { id: 'analytics', label: 'Clinical & Pharmacy Stats' },
        { id: 'audit', label: 'Audit Log Viewer', count: auditLogs.length },
        { id: 'sms', label: 'SMS Gateway Logs', count: smsLogs.length },
      ]}
      quickActions={quickActions}
      topAction={
        <button
          type="button"
          onClick={() => {
            void loadAdminData();
            toast.info('System metrics refreshed.');
          }}
          className="px-4 py-2 rounded-md text-xs font-semibold border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors whitespace-nowrap"
        >
          Refresh Metrics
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
        <DashboardSkeleton kpiCount={4} rows={5} />
      ) : (
        <>
          {activeTab === 'overview' && metrics && (
            <div className="space-y-8">
              <div>
                <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  System Administration Overview
                </h1>
                <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                  USTED Health Services activity summary across patients, appointments, clinical
                  care, and pharmacy operations.
                </p>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/30 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">Registered Patients</p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-[#191919] dark:text-stone-50">
                    {metrics.totalPatients}
                  </p>
                </div>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/30 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">Today / Total Appointments</p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-[#8c003b] dark:text-[#ffc712]">
                    {metrics.todayAppointments} / {metrics.totalAppointments}
                  </p>
                </div>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/30 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">Consultations / Amendments</p>
                  <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-[#191919] dark:text-stone-50">
                    {metrics.totalConsultations} / {metrics.totalAmendments}
                  </p>
                </div>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)] hover:border-[#8c003b]/25 dark:hover:border-[#ffc712]/30 transition-colors">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">Low-Stock Medicines</p>
                  <p
                    className={`mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight ${
                      metrics.lowStockCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {metrics.lowStockCount} / {metrics.totalMedicines}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-5">
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)]">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">Active System Accounts</p>
                  <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#191919] dark:text-stone-50">
                    {metrics.totalUsers}
                  </p>
                </div>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)]">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">
                    Prescriptions (Pending / Fulfilled)
                  </p>
                  <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#191919] dark:text-stone-50">
                    <span className="text-amber-700 dark:text-amber-400">{metrics.pendingPrescriptions}</span> /{' '}
                    <span className="text-emerald-700 dark:text-emerald-400">{metrics.fulfilledPrescriptions}</span>
                  </p>
                </div>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-4 sm:p-5 shadow-[0_1px_2px_rgba(25,25,25,0.04)]">
                  <p className="text-xs font-medium text-[#191919]/60 dark:text-stone-400">Logged SMS Dispatches</p>
                  <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#191919] dark:text-stone-50">
                    {metrics.totalSms}
                  </p>
                </div>
              </div>

              <section className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-[#191919]/10 dark:border-stone-800">
                  <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">Recent Audit Events</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline"
                  >
                    Open Full Audit Log
                  </button>
                </div>
                <div className="divide-y divide-[#191919]/8 dark:divide-stone-800 text-sm">
                  {auditLogs.slice(0, 8).map((log) => (
                    <div
                      key={log.id}
                      className="px-5 py-3.5 flex flex-wrap justify-between gap-2 hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors"
                    >
                      <div>
                        <span className="font-mono text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                          {log.action}
                        </span>{' '}
                        · <span className="font-medium text-[#191919] dark:text-stone-100">{log.entityType}</span>{' '}
                        <span className="text-[#191919]/65 dark:text-stone-400">
                          ({log.user?.fullName || 'System'} · {log.userRole})
                        </span>
                      </div>
                      <span className="font-mono text-xs text-[#191919]/55 dark:text-stone-400 tabular-nums">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'users' && (
            <div className="space-y-8">
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  User Accounts & Role Assignment
                </h1>
                <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                  Create clinical or administrative accounts, update system roles, and manage
                  account access.
                </p>
              </div>

              <form
                onSubmit={handleCreateUser}
                className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-5"
              >
                <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">Provision New Staff Account</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="u-name" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Full Name *
                    </label>
                    <input
                      id="u-name"
                      required
                      value={newUser.fullName}
                      onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="u-email" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Email *
                    </label>
                    <input
                      id="u-email"
                      type="email"
                      required
                      value={newUser.email}
                      onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="u-pass" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Initial Password (min. 8 chars) *
                    </label>
                    <input
                      id="u-pass"
                      type="password"
                      required
                      minLength={8}
                      value={newUser.password}
                      onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="u-role" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      System Role *
                    </label>
                    <select
                      id="u-role"
                      value={newUser.role}
                      onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                      className={INPUT_CLASS}
                    >
                      <option value="DOCTOR">Medical Doctor</option>
                      <option value="RECEPTIONIST">Receptionist</option>
                      <option value="PHARMACIST">Pharmacist</option>
                      <option value="ADMIN">Administrator</option>
                      <option value="PATIENT">Patient</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="u-staff" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Staff ID
                    </label>
                    <input
                      id="u-staff"
                      value={newUser.staffId}
                      onChange={(e) => setNewUser({ ...newUser, staffId: e.target.value })}
                      placeholder="STF-DOC-010"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="u-dept" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Department / Specialization
                    </label>
                    <input
                      id="u-dept"
                      value={newUser.specialization}
                      onChange={(e) => setNewUser({ ...newUser, specialization: e.target.value })}
                      placeholder="General Practice"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-2 border-t border-[#191919]/8 dark:border-stone-800">
                  <button
                    type="submit"
                    disabled={creatingUser}
                    className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 shadow-xs"
                  >
                    {creatingUser ? 'Creating...' : 'Create User Account'}
                  </button>
                </div>
              </form>

              <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                        <th className="py-3 px-5 font-semibold">Full Name</th>
                        <th className="py-3 px-4 font-semibold">Email</th>
                        <th className="py-3 px-4 font-semibold">Role</th>
                        <th className="py-3 px-4 font-semibold">Staff ID</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                        <th className="py-3 px-5 font-semibold text-right">Access</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                      {users.map((u) => (
                        <tr key={u.id} className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors">
                          <td className="py-3.5 px-5 font-medium text-[#191919] dark:text-stone-100">{u.fullName}</td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#191919]/75 dark:text-stone-300">{u.email}</td>
                          <td className="py-3.5 px-4">
                            <select
                              aria-label={`Change role for ${u.fullName}`}
                              value={u.role}
                              onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                              className="px-2.5 py-1.5 text-xs rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:outline-none"
                            >
                              <option value="PATIENT">Patient</option>
                              <option value="RECEPTIONIST">Receptionist</option>
                              <option value="DOCTOR">Medical Doctor</option>
                              <option value="PHARMACIST">Pharmacist</option>
                              <option value="ADMIN">Administrator</option>
                            </select>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#191919]/70 dark:text-stone-400">
                            {u.staffId || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-semibold">
                            <span className={u.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#191919]/45 dark:text-stone-500'}>
                              {u.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <button
                              type="button"
                              onClick={() => void handleToggleUserActive(u)}
                              className="text-xs font-medium underline text-[#191919]/80 dark:text-stone-300 hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors"
                            >
                              {u.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'analytics' && clinicalStats && pharmacyStats && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                    Clinical & Pharmacy Workflow Statistics
                  </h1>
                  <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                    Hover or focus any chart bar to inspect exact diagnostic shares, clinician
                    load, and dispensary fulfillment performance.
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-mono tabular-nums bg-white dark:bg-stone-900 border border-[#191919]/10 dark:border-stone-800 rounded-lg px-4 py-2.5 shrink-0">
                  <div>
                    <span className="text-[#191919]/55 dark:text-stone-400">Fulfillment Rate</span>
                    <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      {fulfillmentRate}%
                    </p>
                  </div>
                  <div className="h-7 w-px bg-[#191919]/10 dark:bg-stone-800" />
                  <div>
                    <span className="text-[#191919]/55 dark:text-stone-400">Finalized</span>
                    <p className="text-sm font-bold text-[#8c003b] dark:text-[#ffc712]">
                      {clinicalStats.finalizedConsultations}/{clinicalStats.totalConsultations}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
                {/* Top ICD-10 Diagnoses with Interactive Animated Bar Chart */}
                <section
                  onMouseLeave={() =>
                    setChartFocus((prev) => (prev?.section === 'clinical' ? null : prev))
                  }
                  className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-5"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                      Top Recorded ICD-10 Diagnoses
                    </h2>
                    <span className="font-mono text-xs text-[#191919]/55 dark:text-stone-400 tabular-nums">
                      {clinicalStats.finalizedConsultations} finalized · {clinicalStats.draftConsultations} draft
                    </span>
                  </div>

                  {/* Interactive Readout Strip */}
                  <div className="rounded-lg px-3.5 py-2.5 bg-[#faf9f7] dark:bg-stone-950/70 border border-[#191919]/8 dark:border-stone-800 text-xs flex items-center justify-between gap-3 min-h-[42px]">
                    {chartFocus?.section === 'clinical' ? (
                      <>
                        <span className="font-medium text-[#191919] dark:text-stone-100 truncate">
                          {chartFocus.label}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-[#8c003b] dark:text-[#ffc712] shrink-0">
                          {chartFocus.metric} · {chartFocus.share}
                        </span>
                      </>
                    ) : (
                      <span className="text-[#191919]/55 dark:text-stone-400">
                        Hover a diagnosis or clinician bar below to inspect share of volume.
                      </span>
                    )}
                  </div>

                  {clinicalStats.topDiagnoses.length === 0 ? (
                    <p className="text-sm text-[#191919]/60 dark:text-stone-400">No diagnoses recorded yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {clinicalStats.topDiagnoses.map((d, idx) => {
                        const barPct = Math.max(8, Math.round((d.count / maxDiagnosisCount) * 100));
                        const sharePct = Math.round((d.count / totalDiagnosisCases) * 100);
                        const detail: ChartFocusDetail = {
                          section: 'clinical',
                          label: `${d.code} — ${d.description}`,
                          metric: `${d.count} ${d.count === 1 ? 'case' : 'cases'}`,
                          share: `${sharePct}% of top diagnoses`,
                        };
                        return (
                          <div
                            key={d.code}
                            tabIndex={0}
                            onMouseEnter={() => setChartFocus(detail)}
                            onFocus={() => setChartFocus(detail)}
                            className="space-y-1.5 rounded-lg p-2 -mx-2 hover:bg-[#8c003b]/[0.04] dark:hover:bg-stone-800/50 focus:bg-[#8c003b]/[0.04] dark:focus:bg-stone-800/50 focus:outline-none transition-colors cursor-default"
                          >
                            <div className="flex items-baseline justify-between gap-4 text-sm">
                              <span className="min-w-0 truncate text-[#191919] dark:text-stone-100">
                                <span className="font-mono font-semibold text-[#8c003b] dark:text-[#ffc712]">
                                  {d.code}
                                </span>{' '}
                                · {d.description}
                              </span>
                              <span className="font-mono tabular-nums text-xs font-semibold text-[#191919] dark:text-stone-200 shrink-0">
                                {d.count} ({sharePct}%)
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-[#191919]/8 dark:bg-stone-800 overflow-hidden">
                              <motion.div
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: 1 }}
                                transition={{
                                  duration: 0.45,
                                  delay: idx * 0.05,
                                  ease: [0.22, 1, 0.36, 1],
                                }}
                                style={{ width: `${barPct}%` }}
                                className="h-full origin-left rounded-full bg-[#8c003b] dark:bg-[#ffc712]"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {clinicalStats.consultationsByDoctor.length > 0 && (
                    <div className="pt-5 border-t border-[#191919]/10 dark:border-stone-800 space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#191919]/55 dark:text-stone-400">
                        Consultations by Clinician
                      </h3>
                      {clinicalStats.consultationsByDoctor.map((doc, idx) => {
                        const barPct = Math.max(8, Math.round((doc.count / maxDoctorCount) * 100));
                        const sharePct = Math.round((doc.count / totalDoctorConsults) * 100);
                        const detail: ChartFocusDetail = {
                          section: 'clinical',
                          label: doc.doctorName,
                          metric: `${doc.count} consultation(s)`,
                          share: `${sharePct}% of clinician load`,
                        };
                        return (
                          <div
                            key={doc.doctorName}
                            tabIndex={0}
                            onMouseEnter={() => setChartFocus(detail)}
                            onFocus={() => setChartFocus(detail)}
                            className="space-y-1 rounded-lg p-1.5 -mx-1.5 hover:bg-[#dd9933]/[0.08] dark:hover:bg-stone-800/50 focus:outline-none transition-colors cursor-default"
                          >
                            <div className="flex justify-between text-xs">
                              <span className="font-medium text-[#191919] dark:text-stone-200">{doc.doctorName}</span>
                              <span className="font-mono tabular-nums font-semibold text-[#191919] dark:text-stone-200">
                                {doc.count} ({sharePct}%)
                              </span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-[#191919]/8 dark:bg-stone-800 overflow-hidden">
                              <motion.div
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: 1 }}
                                transition={{
                                  duration: 0.45,
                                  delay: idx * 0.05,
                                  ease: [0.22, 1, 0.36, 1],
                                }}
                                style={{ width: `${barPct}%` }}
                                className="h-full origin-left rounded-full bg-[#dd9933] dark:bg-amber-400"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Pharmacy Operations Summary with Interactive Status Breakdown Bars */}
                <section
                  onMouseLeave={() =>
                    setChartFocus((prev) => (prev?.section === 'pharmacy' ? null : prev))
                  }
                  className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-5"
                >
                  <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                    Pharmacy Operations Summary
                  </h2>
                  <dl className="grid grid-cols-2 gap-4 text-sm">
                    <div className="p-3.5 rounded-lg bg-[#faf9f7] dark:bg-stone-950/60 border border-[#191919]/8 dark:border-stone-800">
                      <dt className="text-xs text-[#191919]/60 dark:text-stone-400">Total Prescriptions</dt>
                      <dd className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#191919] dark:text-stone-100">
                        {pharmacyStats.totalPrescriptions}
                      </dd>
                    </div>
                    <div className="p-3.5 rounded-lg bg-[#faf9f7] dark:bg-stone-950/60 border border-[#191919]/8 dark:border-stone-800">
                      <dt className="text-xs text-[#191919]/60 dark:text-stone-400">Dispensing Transactions</dt>
                      <dd className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#191919] dark:text-stone-100">
                        {pharmacyStats.totalDispensingEvents}
                      </dd>
                    </div>
                    <div className="p-3.5 rounded-lg bg-[#faf9f7] dark:bg-stone-950/60 border border-[#191919]/8 dark:border-stone-800">
                      <dt className="text-xs text-[#191919]/60 dark:text-stone-400">Total Units Dispensed</dt>
                      <dd className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#8c003b] dark:text-[#ffc712]">
                        {pharmacyStats.totalUnitsDispensed}
                      </dd>
                    </div>
                    <div className="p-3.5 rounded-lg bg-[#faf9f7] dark:bg-stone-950/60 border border-[#191919]/8 dark:border-stone-800">
                      <dt className="text-xs text-[#191919]/60 dark:text-stone-400">Items Below Threshold</dt>
                      <dd
                        className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
                          pharmacyStats.lowStockCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {pharmacyStats.lowStockCount}
                      </dd>
                    </div>
                  </dl>

                  <div className="pt-4 border-t border-[#191919]/10 dark:border-stone-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#191919]/55 dark:text-stone-400">
                        Prescription Fulfillment Breakdown
                      </h3>
                      {chartFocus?.section === 'pharmacy' && (
                        <span className="font-mono text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] tabular-nums">
                          {chartFocus.label}: {chartFocus.share}
                        </span>
                      )}
                    </div>
                    {Object.entries(pharmacyStats.prescriptionsByStatus).map(([status, count], idx) => {
                      const pct = Math.round((count / totalRxForBars) * 100);
                      const detail: ChartFocusDetail = {
                        section: 'pharmacy',
                        label: formatStatusLabel(status),
                        metric: `${count} prescription(s)`,
                        share: `${pct}% (${count}/${pharmacyStats.totalPrescriptions})`,
                      };
                      return (
                        <div
                          key={status}
                          tabIndex={0}
                          onMouseEnter={() => setChartFocus(detail)}
                          onFocus={() => setChartFocus(detail)}
                          className="space-y-1.5 rounded-lg p-1.5 -mx-1.5 hover:bg-[#191919]/[0.03] dark:hover:bg-stone-800/50 focus:outline-none transition-colors cursor-default"
                        >
                          <div className="flex justify-between text-xs">
                            <span className="font-medium text-[#191919] dark:text-stone-200">
                              {formatStatusLabel(status)}
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-[#191919] dark:text-stone-200">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-[#191919]/8 dark:bg-stone-800 overflow-hidden">
                            <motion.div
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{
                                duration: 0.45,
                                delay: idx * 0.06,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                              style={{ width: `${Math.max(count > 0 ? 6 : 0, pct)}%` }}
                              className={`h-full origin-left rounded-full ${rxBarColor(status)}`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                    Immutable System Audit Log
                  </h1>
                  <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                    Tracks authentication, registration, queue updates, clinical amendments,
                    dispensing, and administrative actions.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                  <select
                    value={auditFilter}
                    onChange={(e) => setAuditFilter(e.target.value)}
                    className="w-full sm:w-auto px-3.5 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                  >
                    <option value="ALL">All Entities</option>
                    <option value="Consultation">Clinical Consultations</option>
                    <option value="Prescription">Prescriptions</option>
                    <option value="Appointment">Appointments</option>
                    <option value="Patient">Patients</option>
                    <option value="Medicine">Pharmacy Inventory</option>
                    <option value="User">User Accounts</option>
                  </select>
                  <button
                    type="button"
                    onClick={exportAuditCsv}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Audit CSV
                  </button>
                </div>
              </div>

              <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                        <th className="py-3 px-5 font-semibold">Timestamp</th>
                        <th className="py-3 px-4 font-semibold">Actor & Role</th>
                        <th className="py-3 px-4 font-semibold">Action</th>
                        <th className="py-3 px-4 font-semibold">Entity</th>
                        <th className="py-3 px-5 font-semibold">Details / Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                      {auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors">
                          <td className="py-3.5 px-5 font-mono text-xs whitespace-nowrap text-[#191919]/75 dark:text-stone-300">
                            {formatDateTime(log.createdAt)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="font-medium text-[#191919] dark:text-stone-100">
                              {log.user?.fullName || 'System'}
                            </span>
                            <span className="block text-xs font-mono text-[#191919]/55 dark:text-stone-400">
                              {log.userRole}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#8c003b] dark:text-[#ffc712] font-semibold">
                            {log.action}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#191919]/75 dark:text-stone-300">
                            {log.entityType} · {log.entityId.slice(0, 10)}
                          </td>
                          <td className="py-3.5 px-5 text-xs text-[#191919]/75 dark:text-stone-300 max-w-md break-words">
                            {log.reason && (
                              <p className="font-medium text-[#191919] dark:text-stone-100">Reason: {log.reason}</p>
                            )}
                            {log.updatedValues && (
                              <p className="font-mono text-[11px] text-[#191919]/60 dark:text-stone-400 mt-0.5">
                                {log.updatedValues}
                              </p>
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

          {activeTab === 'sms' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                    System SMS Gateway Logs
                  </h1>
                  <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                    Active Provider Mode:{' '}
                    <span className="font-mono font-semibold text-[#8c003b] dark:text-[#ffc712]">{smsMode}</span>.
                    Simulated messages are explicitly tagged <span className="font-mono">SIMULATED</span>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={exportSmsCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export SMS CSV
                </button>
              </div>
              <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[740px] text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                        <th className="py-3 px-5 font-semibold">Timestamp</th>
                        <th className="py-3 px-4 font-semibold">Recipient</th>
                        <th className="py-3 px-4 font-semibold">Event</th>
                        <th className="py-3 px-4 font-semibold">Message</th>
                        <th className="py-3 px-5 font-semibold">Status & Reference</th>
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
                          <td className="py-3.5 px-4 text-xs text-[#191919]/80 dark:text-stone-300">
                            {formatStatusLabel(log.messageType)}
                          </td>
                          <td className="py-3.5 px-4 text-xs max-w-md text-[#191919] dark:text-stone-200">
                            {log.messageContent}
                          </td>
                          <td className="py-3.5 px-5 font-mono text-xs">
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">{log.deliveryStatus}</span>{' '}
                            <span className="text-[#191919]/65 dark:text-stone-400">({log.provider})</span>
                            {log.providerReference && (
                              <span className="block text-[11px] text-[#191919]/50 dark:text-stone-500 mt-0.5">
                                {log.providerReference}
                              </span>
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
    </WorkspaceLayout>
  );
}
