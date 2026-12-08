import { useEffect, useState, useCallback } from 'react';
import { Download, Printer } from 'lucide-react';
import { WorkspaceLayout, WorkspaceQuickAction } from '../components/WorkspaceLayout';
import { DashboardSkeleton } from '../components/ShimmerSkeleton';
import { PrintableSlipModal, PrintableSlipData } from '../components/PrintableSlipModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useClinicSync } from '../hooks/useClinicSync';
import { api, extractApiError } from '../services/api';
import { downloadCsv } from '../utils/exportCsv';
import {
  DispensingRecord,
  MedicineRecord,
  PrescriptionRecord,
  SMSLogRecord,
  formatDateTime,
  formatStatusLabel,
} from '../types/ccis';

interface StockMovementRow {
  id: string;
  movementType: string;
  quantityChange: number;
  previousQuantity: number;
  newQuantity: number;
  reason: string;
  createdAt: string;
  medicine: { medicineCode: string; name: string; unit: string };
  performedBy: { fullName: string; role: string };
}

function rxStatusClass(status: string): string {
  switch (status) {
    case 'FULFILLED':
      return 'text-emerald-700 dark:text-emerald-400 font-semibold';
    case 'PARTIALLY_DISPENSED':
    case 'PENDING_BACKORDER':
      return 'text-amber-700 dark:text-amber-400 font-semibold';
    case 'PENDING':
      return 'text-[#8c003b] dark:text-[#ffc712] font-semibold';
    default:
      return 'text-[#191919]/70 dark:text-stone-400 font-medium';
  }
}

const INPUT_CLASS =
  'mt-1 w-full px-3 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none transition-colors';

export function PharmacistDashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('queue');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [queue, setQueue] = useState<PrescriptionRecord[]>([]);
  const [medicines, setMedicines] = useState<MedicineRecord[]>([]);
  const [lowStock, setLowStock] = useState<MedicineRecord[]>([]);
  const [expiringSoon, setExpiringSoon] = useState<MedicineRecord[]>([]);
  const [movements, setMovements] = useState<StockMovementRow[]>([]);
  const [dispensings, setDispensings] = useState<DispensingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [printSlip, setPrintSlip] = useState<PrintableSlipData | null>(null);

  // Active Dispensing Workspace
  const [selectedRx, setSelectedRx] = useState<PrescriptionRecord | null>(null);
  const [dispenseQtyMap, setDispenseQtyMap] = useState<Record<string, number>>({});
  const [dispenseNotes, setDispenseNotes] = useState('');
  const [markBackorder, setMarkBackorder] = useState(false);
  const [dispensingBusy, setDispensingBusy] = useState(false);

  // Medicine Catalogue search & add form
  const [medSearch, setMedSearch] = useState('');
  const [newMed, setNewMed] = useState({
    name: '',
    genericName: '',
    strength: '',
    dosageForm: 'Tablet',
    description: '',
    availableQuantity: '50',
    reorderThreshold: '20',
    unit: 'tablets',
    expiryDate: '',
  });
  const [addingMed, setAddingMed] = useState(false);

  // Restock inline form
  const [restockTargetId, setRestockTargetId] = useState<string | null>(null);
  const [restockDelta, setRestockDelta] = useState('50');
  const [restockReason, setRestockReason] = useState('USTED pharmacy supply replenishment');
  const [restockBusy, setRestockBusy] = useState(false);

  const loadPharmacyData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [queueRes, invRes, lowRes] = await Promise.all([
          api.get<{ prescriptions: PrescriptionRecord[] }>('/pharmacy/queue', {
            params: { status: statusFilter !== 'ALL' ? statusFilter : undefined },
          }),
          api.get<{
            medicines: MedicineRecord[];
            recentMovements: StockMovementRow[];
            recentDispensings: DispensingRecord[];
          }>('/pharmacy/inventory'),
          api.get<{ lowStock: MedicineRecord[]; expiringSoon: MedicineRecord[] }>(
            '/pharmacy/low-stock'
          ),
        ]);
        setQueue(queueRes.data.prescriptions);
        setMedicines(invRes.data.medicines);
        setMovements(invRes.data.recentMovements);
        setDispensings(invRes.data.recentDispensings);
        setLowStock(lowRes.data.lowStock);
        setExpiringSoon(lowRes.data.expiringSoon);
      } catch (err) {
        if (!silent) setError(extractApiError(err, 'Failed to load pharmacy records.'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [statusFilter]
  );

  useEffect(() => {
    void loadPharmacyData();
  }, [loadPharmacyData]);

  useClinicSync({
    currentRole: user?.role,
    onRefresh: () => loadPharmacyData(true),
    onEvent: (event) => {
      if (event.topic === 'PRESCRIPTION_ISSUED' || event.topic === 'CONSULTATION_SAVED') {
        toast.info(event.summary, 'New Pharmacy Order');
      }
    },
  });

  const openDispensePanel = (rx: PrescriptionRecord) => {
    setSelectedRx(rx);
    setDispenseNotes('');
    setMarkBackorder(false);
    const initialMap: Record<string, number> = {};
    for (const item of rx.items) {
      const remaining = Math.max(0, item.quantityPrescribed - item.quantityDispensed);
      const stock = item.medicine?.availableQuantity ?? 0;
      initialMap[item.id] = Math.min(remaining, stock);
    }
    setDispenseQtyMap(initialMap);
    setError(null);
    setNotice(null);
  };

  const handleDispenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRx) return;
    setDispensingBusy(true);
    setError(null);
    setNotice(null);
    try {
      const items = selectedRx.items.map((item) => ({
        prescriptionItemId: item.id,
        quantityToDispense: Number(dispenseQtyMap[item.id] ?? 0),
      }));

      const res = await api.post<{
        prescription: PrescriptionRecord;
        smsNotification: SMSLogRecord | null;
      }>('/pharmacy/dispense', {
        prescriptionId: selectedRx.id,
        notes: dispenseNotes,
        markBackorderIfInsufficient: markBackorder,
        items,
      });

      const updated = res.data.prescription;
      setSelectedRx(updated);
      const smsMsg = res.data.smsNotification
        ? ` Collection SMS ${res.data.smsNotification.deliveryStatus} (${res.data.smsNotification.provider}) to ${res.data.smsNotification.phoneNumber}.`
        : '';
      const msg = `Prescription ${updated.prescriptionNumber} updated to ${formatStatusLabel(updated.status)}. Inventory stock depleted atomically.${smsMsg}`;
      setNotice(msg);
      toast.success(`Dispensed ${updated.prescriptionNumber} (${formatStatusLabel(updated.status)}).`);
      await loadPharmacyData(true);
    } catch (err) {
      const msg = extractApiError(err, 'Unable to process dispensing.');
      setError(msg);
      toast.error(msg);
    } finally {
      setDispensingBusy(false);
    }
  };

  const handleAddMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingMed(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ medicine: MedicineRecord }>('/pharmacy/medicines', {
        name: newMed.name,
        genericName: newMed.genericName || undefined,
        strength: newMed.strength,
        dosageForm: newMed.dosageForm,
        description: newMed.description || undefined,
        availableQuantity: Number(newMed.availableQuantity),
        reorderThreshold: Number(newMed.reorderThreshold),
        unit: newMed.unit,
        expiryDate: newMed.expiryDate || '',
      });
      const msg = `Added ${res.data.medicine.name} (${res.data.medicine.medicineCode}) to catalogue.`;
      setNotice(msg);
      toast.success(msg);
      setNewMed({
        name: '',
        genericName: '',
        strength: '',
        dosageForm: 'Tablet',
        description: '',
        availableQuantity: '50',
        reorderThreshold: '20',
        unit: 'tablets',
        expiryDate: '',
      });
      await loadPharmacyData(true);
    } catch (err) {
      const msg = extractApiError(err, 'Failed to add medicine.');
      setError(msg);
      toast.error(msg);
    } finally {
      setAddingMed(false);
    }
  };

  const handleRestock = async (medicineId: string) => {
    const delta = Number(restockDelta);
    if (!Number.isInteger(delta) || delta === 0) {
      const msg = 'Enter a non-zero integer stock adjustment.';
      setError(msg);
      toast.error(msg);
      return;
    }
    setRestockBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.put<{ medicine: MedicineRecord }>(`/pharmacy/medicines/${medicineId}`, {
        restockDelta: delta,
        reason: restockReason,
      });
      const msg = `Updated ${res.data.medicine.name} stock to ${res.data.medicine.availableQuantity} ${res.data.medicine.unit}.`;
      setNotice(msg);
      toast.success(msg);
      setRestockTargetId(null);
      await loadPharmacyData(true);
    } catch (err) {
      const msg = extractApiError(err, 'Failed to update stock.');
      setError(msg);
      toast.error(msg);
    } finally {
      setRestockBusy(false);
    }
  };

  const openPharmacyRxSlip = (rx: PrescriptionRecord) => {
    setPrintSlip({
      documentType: 'USTED Pharmacy Dispensing & Prescription Slip',
      referenceNumber: rx.prescriptionNumber,
      issuedAt: formatDateTime(rx.createdAt),
      fields: [
        { label: 'Patient Name', value: rx.patient?.legalName || '—' },
        { label: 'Patient Number', value: rx.patient?.patientNumber || '—', mono: true },
        { label: 'Prescribing Clinician', value: rx.doctor?.fullName || '—' },
        { label: 'Fulfillment Status', value: formatStatusLabel(rx.status) },
        { label: 'Recorded Allergies', value: rx.patient?.allergies || 'None recorded' },
      ],
      itemsHeading: 'Prescribed & Dispensed Medications',
      items: rx.items.map((item) => ({
        primary: `${item.medicineName} (${item.strength})`,
        secondary: `${item.dosage} · ${item.frequency} · ${item.duration}${item.instructions ? ` — ${item.instructions}` : ''}`,
        right: `${item.quantityDispensed}/${item.quantityPrescribed} dispensed`,
      })),
      footerNote:
        'Verified at USTED Campus Pharmacy Dispensary. Follow dosage instructions strictly and contact USTED Health Services if adverse reactions occur.',
    });
  };

  const exportInventoryCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `usted-pharmacy-inventory-${today}.csv`,
      [
        'Code',
        'Medicine Name',
        'Generic Name',
        'Dosage Form',
        'Strength',
        'Available Quantity',
        'Unit',
        'Reorder Threshold',
        'Stock Status',
        'Expiry Date',
      ],
      medicines.map((m) => [
        m.medicineCode,
        m.name,
        m.genericName || '',
        m.dosageForm,
        m.strength,
        m.availableQuantity,
        m.unit,
        m.reorderThreshold,
        m.availableQuantity <= m.reorderThreshold ? 'LOW_STOCK' : 'ADEQUATE',
        m.expiryDate || '',
      ])
    );
    toast.success(`Exported ${medicines.length} formulary items to CSV.`);
  };

  const exportLowStockCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `usted-pharmacy-low-stock-${today}.csv`,
      ['Code', 'Medicine Name', 'Strength', 'Available Quantity', 'Reorder Threshold', 'Unit', 'Expiry Date'],
      lowStock.map((m) => [
        m.medicineCode,
        m.name,
        m.strength,
        m.availableQuantity,
        m.reorderThreshold,
        m.unit,
        m.expiryDate || '',
      ])
    );
    toast.success(`Exported ${lowStock.length} low-stock alert(s) to CSV.`);
  };

  const pendingCount = queue.filter((q) => q.status !== 'FULFILLED').length;
  const filteredMedicines = medicines.filter((m) => {
    const q = medSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      (m.genericName || '').toLowerCase().includes(q) ||
      m.medicineCode.toLowerCase().includes(q)
    );
  });

  const quickActions: WorkspaceQuickAction[] = [
    {
      id: 'refresh-pharmacy',
      label: 'Refresh dispensing queue & inventory',
      hint: 'Sync',
      onSelect: () => {
        void loadPharmacyData(true);
        toast.info('Pharmacy records refreshed.');
      },
    },
    {
      id: 'export-inventory-csv',
      label: 'Export full pharmacy inventory (CSV)',
      hint: `${medicines.length} items`,
      onSelect: exportInventoryCsv,
    },
    {
      id: 'export-lowstock-csv',
      label: 'Export low-stock procurement alerts (CSV)',
      hint: `${lowStock.length} alerts`,
      onSelect: exportLowStockCsv,
    },
  ];

  return (
    <WorkspaceLayout
      workspaceTitle="Pharmacy & Dispensing"
      activeTab={activeTab}
      onSelectTab={(id) => {
        setActiveTab(id);
        setError(null);
      }}
      navItems={[
        { id: 'queue', label: 'Dispensing Queue', count: pendingCount },
        { id: 'catalogue', label: 'Medicine Catalogue', count: medicines.length },
        { id: 'low-stock', label: 'Low-Stock Alerts', count: lowStock.length },
        { id: 'history', label: 'Dispensing History', count: dispensings.length },
      ]}
      quickActions={quickActions}
      topAction={
        <button
          type="button"
          onClick={() => {
            void loadPharmacyData(true);
            toast.info('Pharmacy records refreshed.');
          }}
          className="px-4 py-2 rounded-md text-xs font-semibold border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors whitespace-nowrap"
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
                  <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                    Incoming Electronic Prescriptions
                  </h1>
                  <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                    Validate stock, process full or partial dispensing, and automatically notify
                    patients via SMS upon fulfillment.
                  </p>
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full sm:w-auto px-3.5 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="PARTIALLY_DISPENSED">Partially Dispensed</option>
                  <option value="PENDING_BACKORDER">Pending Backorder</option>
                  <option value="FULFILLED">Fulfilled</option>
                </select>
              </div>

              {selectedRx && (
                <form
                  onSubmit={handleDispenseSubmit}
                  className="rounded-xl border-2 border-[#8c003b]/35 dark:border-[#ffc712]/40 p-5 sm:p-6 space-y-5 bg-white dark:bg-stone-900 shadow-md"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#191919]/10 dark:border-stone-800 pb-4">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                        Dispensing Workspace · {selectedRx.prescriptionNumber}
                      </p>
                      <h2 className="mt-1 font-display text-lg font-semibold text-[#191919] dark:text-stone-100">
                        {selectedRx.patient?.legalName} ({selectedRx.patient?.patientNumber})
                      </h2>
                      <p className="mt-1 text-xs text-[#191919]/65 dark:text-stone-400">
                        Prescribed by {selectedRx.doctor?.fullName} · Allergies:{' '}
                        <span className="font-medium text-[#191919] dark:text-stone-200">
                          {selectedRx.patient?.allergies || 'None recorded'}
                        </span>{' '}
                        · Status:{' '}
                        <span className={rxStatusClass(selectedRx.status)}>
                          {formatStatusLabel(selectedRx.status)}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => openPharmacyRxSlip(selectedRx)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border border-[#191919]/20 dark:border-stone-700 text-[#191919] dark:text-stone-100 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print Rx Slip
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedRx(null)}
                        className="text-xs font-medium underline text-[#191919]/65 dark:text-stone-400 hover:text-[#8c003b] dark:hover:text-[#ffc712]"
                      >
                        Close Workspace
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                          <th className="py-2.5 px-3 font-semibold">Medicine & Instructions</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Prescribed</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Already Dispensed</th>
                          <th className="py-2.5 px-3 font-semibold text-right">In Stock</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Dispense Now</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                        {selectedRx.items.map((item) => {
                          const remaining = Math.max(
                            0,
                            item.quantityPrescribed - item.quantityDispensed
                          );
                          const stock = item.medicine?.availableQuantity ?? 0;
                          const shortage = stock < remaining;
                          return (
                            <tr key={item.id}>
                              <td className="py-3 px-3">
                                <p className="font-medium text-[#191919] dark:text-stone-100">
                                  {item.medicineName} ({item.strength})
                                </p>
                                <p className="text-xs text-[#191919]/60 dark:text-stone-400 mt-0.5">
                                  {item.dosage} · {item.frequency} · {item.duration}
                                  {item.instructions ? ` · ${item.instructions}` : ''}
                                </p>
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums dark:text-stone-200">
                                {item.quantityPrescribed}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums dark:text-stone-200">
                                {item.quantityDispensed}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums">
                                <span
                                  className={
                                    shortage
                                      ? 'font-bold text-amber-700 dark:text-amber-400 underline'
                                      : 'font-semibold text-emerald-700 dark:text-emerald-400'
                                  }
                                >
                                  {stock} {item.medicine?.unit || ''}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right">
                                {selectedRx.status === 'FULFILLED' || remaining === 0 ? (
                                  <span className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                    Complete
                                  </span>
                                ) : (
                                  <input
                                    type="number"
                                    min={0}
                                    max={remaining}
                                    value={dispenseQtyMap[item.id] ?? 0}
                                    onChange={(e) =>
                                      setDispenseQtyMap((prev) => ({
                                        ...prev,
                                        [item.id]: Number(e.target.value),
                                      }))
                                    }
                                    className="w-20 px-2.5 py-1.5 text-right font-mono text-sm rounded-md border border-[#191919]/25 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                                  />
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {selectedRx.status !== 'FULFILLED' && (
                    <div className="pt-4 border-t border-[#191919]/10 dark:border-stone-800 space-y-3.5">
                      <input
                        type="text"
                        value={dispenseNotes}
                        onChange={(e) => setDispenseNotes(e.target.value)}
                        placeholder="Dispensing counseling notes (optional)"
                        className="w-full px-3.5 py-2 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                      />
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <label className="inline-flex items-center gap-2 text-xs text-[#191919]/80 dark:text-stone-300">
                          <input
                            type="checkbox"
                            checked={markBackorder}
                            onChange={(e) => setMarkBackorder(e.target.checked)}
                            className="accent-[#8c003b]"
                          />
                          Flag remaining unavailable items as Pending Backorder
                        </label>
                        <button
                          type="submit"
                          disabled={dispensingBusy}
                          className="w-full sm:w-auto px-6 py-2.5 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 shadow-xs"
                        >
                          {dispensingBusy ? 'Processing Transaction...' : 'Confirm Dispensing'}
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              )}

              <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                        <th className="py-3 px-5 font-semibold">Prescription #</th>
                        <th className="py-3 px-4 font-semibold">Patient</th>
                        <th className="py-3 px-4 font-semibold">Clinician</th>
                        <th className="py-3 px-4 font-semibold">Items</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                        <th className="py-3 px-5 font-semibold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                      {queue.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 px-4 text-center text-[#191919]/55 dark:text-stone-400">
                            No prescriptions match the selected filter.
                          </td>
                        </tr>
                      ) : (
                        queue.map((rx) => (
                          <tr key={rx.id} className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors">
                            <td className="py-3.5 px-5 font-mono text-xs dark:text-stone-300">{rx.prescriptionNumber}</td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-[#191919] dark:text-stone-100">{rx.patient?.legalName}</p>
                              <p className="text-xs font-mono text-[#191919]/55 dark:text-stone-400">
                                {rx.patient?.patientNumber}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap dark:text-stone-200">{rx.doctor?.fullName}</td>
                            <td className="py-3.5 px-4 font-mono text-xs tabular-nums dark:text-stone-300">
                              {rx.items.length} item(s)
                            </td>
                            <td className={`py-3.5 px-4 text-xs whitespace-nowrap ${rxStatusClass(rx.status)}`}>
                              {formatStatusLabel(rx.status)}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => openPharmacyRxSlip(rx)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                Slip
                              </button>
                              <button
                                type="button"
                                onClick={() => openDispensePanel(rx)}
                                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                                  rx.status === 'FULFILLED'
                                    ? 'border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712]'
                                    : 'text-white bg-[#8c003b] hover:bg-[#730030] shadow-xs'
                                }`}
                              >
                                {rx.status === 'FULFILLED' ? 'View Details' : 'Dispense'}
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

          {activeTab === 'catalogue' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                    USTED Pharmacy Medicine Catalogue
                  </h1>
                  <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                    Add approved formulary items, adjust inventory quantities, and monitor reorder
                    thresholds.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={exportInventoryCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Inventory CSV
                </button>
              </div>

              {/* Add New Medicine Form */}
              <form
                onSubmit={handleAddMedicine}
                className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6 space-y-5"
              >
                <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">Add Medicine to Formulary</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div>
                    <label htmlFor="m-name" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Medicine Name *
                    </label>
                    <input
                      id="m-name"
                      required
                      value={newMed.name}
                      onChange={(e) => setNewMed({ ...newMed, name: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="m-gen" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Generic Name
                    </label>
                    <input
                      id="m-gen"
                      value={newMed.genericName}
                      onChange={(e) => setNewMed({ ...newMed, genericName: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="m-str" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Strength *
                    </label>
                    <input
                      id="m-str"
                      required
                      value={newMed.strength}
                      onChange={(e) => setNewMed({ ...newMed, strength: e.target.value })}
                      placeholder="500 mg"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="m-form" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Dosage Form *
                    </label>
                    <input
                      id="m-form"
                      required
                      value={newMed.dosageForm}
                      onChange={(e) => setNewMed({ ...newMed, dosageForm: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="m-qty" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Opening Stock *
                    </label>
                    <input
                      id="m-qty"
                      type="number"
                      min={0}
                      required
                      value={newMed.availableQuantity}
                      onChange={(e) => setNewMed({ ...newMed, availableQuantity: e.target.value })}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="m-thr" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Reorder Threshold *
                    </label>
                    <input
                      id="m-thr"
                      type="number"
                      min={0}
                      required
                      value={newMed.reorderThreshold}
                      onChange={(e) => setNewMed({ ...newMed, reorderThreshold: e.target.value })}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="m-unit" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Unit *
                    </label>
                    <input
                      id="m-unit"
                      required
                      value={newMed.unit}
                      onChange={(e) => setNewMed({ ...newMed, unit: e.target.value })}
                      placeholder="tablets, capsules, sachets"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="m-exp" className="block text-xs font-medium text-[#191919]/70 dark:text-stone-300">
                      Expiry Date
                    </label>
                    <input
                      id="m-exp"
                      type="date"
                      value={newMed.expiryDate}
                      onChange={(e) => setNewMed({ ...newMed, expiryDate: e.target.value })}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-2 border-t border-[#191919]/8 dark:border-stone-800">
                  <button
                    type="submit"
                    disabled={addingMed}
                    className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors disabled:opacity-50 shadow-xs"
                  >
                    {addingMed ? 'Adding...' : 'Add Medicine'}
                  </button>
                </div>
              </form>

              <div className="space-y-4">
                <input
                  type="search"
                  value={medSearch}
                  onChange={(e) => setMedSearch(e.target.value)}
                  placeholder="Search catalogue by medicine code, name, or generic name..."
                  className="w-full max-w-md px-3.5 py-2.5 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none"
                />

                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[780px] text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                          <th className="py-3 px-5 font-semibold">Code</th>
                          <th className="py-3 px-4 font-semibold">Medicine</th>
                          <th className="py-3 px-4 font-semibold">Form & Strength</th>
                          <th className="py-3 px-4 font-semibold text-right">Available</th>
                          <th className="py-3 px-4 font-semibold text-right">Threshold</th>
                          <th className="py-3 px-4 font-semibold">Expiry</th>
                          <th className="py-3 px-5 font-semibold text-right">Stock Update</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                        {filteredMedicines.map((med) => {
                          const isLow = med.availableQuantity <= med.reorderThreshold;
                          return (
                            <tr key={med.id} className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors">
                              <td className="py-3.5 px-5 font-mono text-xs text-[#191919]/75 dark:text-stone-300">
                                {med.medicineCode}
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="font-medium text-[#191919] dark:text-stone-100">{med.name}</p>
                                {med.genericName && (
                                  <p className="text-xs text-[#191919]/55 dark:text-stone-400">{med.genericName}</p>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-xs text-[#191919]/80 dark:text-stone-300">
                                {med.dosageForm} · {med.strength}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                                <span className={isLow ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}>
                                  {med.availableQuantity} {med.unit}
                                </span>
                                {isLow && (
                                  <span className="block text-[11px] font-sans font-medium text-amber-700 dark:text-amber-400">
                                    Low Stock
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#191919]/70 dark:text-stone-400">
                                {med.reorderThreshold}
                              </td>
                              <td className="py-3.5 px-4 font-mono text-xs whitespace-nowrap text-[#191919]/75 dark:text-stone-300">
                                {med.expiryDate || '—'}
                              </td>
                              <td className="py-3.5 px-5 text-right whitespace-nowrap">
                                {restockTargetId === med.id ? (
                                  <div className="inline-flex items-center gap-2">
                                    <input
                                      type="number"
                                      value={restockDelta}
                                      onChange={(e) => setRestockDelta(e.target.value)}
                                      className="w-20 px-2 py-1 text-xs font-mono rounded-md border border-[#191919]/25 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:outline-none"
                                      aria-label="Stock quantity delta"
                                    />
                                    <button
                                      type="button"
                                      disabled={restockBusy}
                                      onClick={() => void handleRestock(med.id)}
                                      className="px-2.5 py-1 rounded-md text-xs font-semibold text-white bg-[#8c003b] hover:bg-[#730030]"
                                    >
                                      Apply
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setRestockTargetId(null)}
                                      className="text-xs underline text-[#191919]/65 dark:text-stone-400 hover:text-[#191919] dark:hover:text-stone-200"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRestockTargetId(med.id);
                                      setRestockDelta('50');
                                      setRestockReason('USTED pharmacy supply replenishment');
                                    }}
                                    className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline"
                                  >
                                    Restock / Adjust
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'low-stock' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                    Low-Stock Warnings & Expiry Monitoring
                  </h1>
                  <p className="mt-1 text-sm text-[#191919]/65 dark:text-stone-400">
                    Medicines at or below their configured reorder threshold require procurement
                    replenishment.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={exportLowStockCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Low-Stock CSV
                </button>
              </div>

              <section className="space-y-3">
                <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                  Below Reorder Threshold ({lowStock.length})
                </h2>
                {lowStock.length === 0 ? (
                  <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-6 text-sm text-emerald-800 dark:text-emerald-400">
                    All catalogue items are currently above reorder thresholds.
                  </div>
                ) : (
                  <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[600px] text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                            <th className="py-3 px-5 font-semibold">Code</th>
                            <th className="py-3 px-4 font-semibold">Medicine</th>
                            <th className="py-3 px-4 font-semibold text-right">Available</th>
                            <th className="py-3 px-4 font-semibold text-right">Reorder Level</th>
                            <th className="py-3 px-5 font-semibold text-right">Quick Restock (+50)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                          {lowStock.map((m) => (
                            <tr key={m.id} className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors">
                              <td className="py-3.5 px-5 font-mono text-xs dark:text-stone-300">{m.medicineCode}</td>
                              <td className="py-3.5 px-4 font-medium text-[#191919] dark:text-stone-100">
                                {m.name} ({m.strength})
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                                {m.availableQuantity} {m.unit}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#191919]/70 dark:text-stone-400">
                                {m.reorderThreshold} {m.unit}
                              </td>
                              <td className="py-3.5 px-5 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRestockDelta('50');
                                    setRestockReason('Low-stock threshold replenishment');
                                    void handleRestock(m.id);
                                  }}
                                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold text-white bg-[#8c003b] hover:bg-[#730030] transition-colors shadow-xs"
                                >
                                  Add 50 {m.unit}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>

              <section className="space-y-3">
                <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                  Expiring Within 90 Days ({expiringSoon.length})
                </h2>
                {expiringSoon.length === 0 ? (
                  <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-6 text-sm text-[#191919]/60 dark:text-stone-400">
                    No medicines expiring within the next 90 days.
                  </div>
                ) : (
                  <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] divide-y divide-[#191919]/8 dark:divide-stone-800 text-sm overflow-hidden">
                    {expiringSoon.map((m) => (
                      <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                        <span className="font-medium text-[#191919] dark:text-stone-100">
                          {m.name} <span className="font-mono text-xs text-[#191919]/60 dark:text-stone-400">({m.medicineCode})</span>
                        </span>
                        <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-400">
                          Expiry: {m.expiryDate}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-8">
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#191919] dark:text-stone-50">
                  Dispensing & Stock Movement History
                </h1>
              </div>

              <section className="space-y-3">
                <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                  Recent Dispensing Records ({dispensings.length})
                </h2>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[740px] text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                          <th className="py-3 px-5 font-semibold">Timestamp</th>
                          <th className="py-3 px-4 font-semibold">Prescription & Patient</th>
                          <th className="py-3 px-4 font-semibold">Medicine</th>
                          <th className="py-3 px-4 font-semibold text-right">Qty Dispensed</th>
                          <th className="py-3 px-4 font-semibold text-right">Stock Before → After</th>
                          <th className="py-3 px-5 font-semibold">Pharmacist</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                        {dispensings.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-7 px-4 text-center text-[#191919]/55 dark:text-stone-400">
                              No dispensing records recorded yet.
                            </td>
                          </tr>
                        ) : (
                          dispensings.map((d) => (
                            <tr key={d.id} className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors">
                              <td className="py-3.5 px-5 font-mono text-xs whitespace-nowrap text-[#191919]/75 dark:text-stone-300">
                                {formatDateTime(d.dispensedAt)}
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="font-mono text-xs font-medium text-[#191919] dark:text-stone-100">
                                  {d.prescription?.prescriptionNumber}
                                </span>
                                <span className="block text-xs text-[#191919]/65 dark:text-stone-400">
                                  {d.prescription?.patient.legalName}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 font-medium dark:text-stone-200">
                                {d.medicine?.name} ({d.medicine?.strength})
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#8c003b] dark:text-[#ffc712]">
                                {d.quantityDispensed}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#191919]/70 dark:text-stone-400">
                                {d.previousStock} → {d.newStock}
                              </td>
                              <td className="py-3.5 px-5 text-xs text-[#191919]/80 dark:text-stone-300">
                                {d.pharmacist?.fullName}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <h2 className="text-base font-semibold text-[#191919] dark:text-stone-100">
                  Inventory Stock Movements ({movements.length})
                </h2>
                <div className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/60 text-xs text-[#191919]/65 dark:text-stone-400">
                          <th className="py-3 px-5 font-semibold">Timestamp</th>
                          <th className="py-3 px-4 font-semibold">Medicine</th>
                          <th className="py-3 px-4 font-semibold">Type</th>
                          <th className="py-3 px-4 font-semibold text-right">Change</th>
                          <th className="py-3 px-5 font-semibold">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#191919]/8 dark:divide-stone-800">
                        {movements.map((mv) => (
                          <tr key={mv.id} className="hover:bg-[#8c003b]/[0.02] dark:hover:bg-stone-800/40 transition-colors">
                            <td className="py-3.5 px-5 font-mono text-xs whitespace-nowrap text-[#191919]/75 dark:text-stone-300">
                              {formatDateTime(mv.createdAt)}
                            </td>
                            <td className="py-3.5 px-4 font-medium dark:text-stone-100">
                              {mv.medicine.name}{' '}
                              <span className="font-mono text-xs font-normal text-[#191919]/55 dark:text-stone-400">
                                ({mv.medicine.medicineCode})
                              </span>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs text-[#191919]/70 dark:text-stone-400">
                              {mv.movementType}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                              <span className={mv.quantityChange > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#8c003b] dark:text-[#ffc712]'}>
                                {mv.quantityChange > 0 ? `+${mv.quantityChange}` : mv.quantityChange}
                              </span>{' '}
                              <span className="text-xs font-normal text-[#191919]/60 dark:text-stone-400">
                                ({mv.previousQuantity} → {mv.newQuantity})
                              </span>
                            </td>
                            <td className="py-3.5 px-5 text-xs text-[#191919]/75 dark:text-stone-300">{mv.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            </div>
          )}
        </>
      )}

      <PrintableSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
    </WorkspaceLayout>
  );
}
