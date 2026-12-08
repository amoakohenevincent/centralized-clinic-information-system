import { Check, Printer } from 'lucide-react';
import { motion } from 'motion/react';
import { AppointmentRecord, PrescriptionRecord, formatStatusLabel } from '../types/ccis';
import { CLINICAL_EASE } from './MotionPrimitives';

interface VisitProgressTrackerProps {
  appointment: AppointmentRecord;
  relatedPrescription?: PrescriptionRecord;
  onPrintSlip: (apt: AppointmentRecord) => void;
}

const STAGES = [
  { key: 'BOOKED', number: '01', label: 'Booked', detail: 'Slot confirmed' },
  { key: 'CHECKED_IN', number: '02', label: 'Checked In', detail: 'In waiting queue' },
  { key: 'IN_CONSULTATION', number: '03', label: 'Consultation', detail: 'With clinician' },
  { key: 'COMPLETED', number: '04', label: 'Care Complete', detail: 'Summary / Rx ready' },
];

function resolveStageIndex(
  appointment: AppointmentRecord,
  relatedPrescription?: PrescriptionRecord
): number {
  if (appointment.status === 'BOOKED') return 0;
  if (appointment.status === 'CHECKED_IN') return 1;
  if (appointment.status === 'IN_CONSULTATION') return 2;
  if (appointment.status === 'COMPLETED') {
    if (relatedPrescription && relatedPrescription.status === 'FULFILLED') return 3;
    return 3;
  }
  return 0;
}

export function VisitProgressTracker({
  appointment,
  relatedPrescription,
  onPrintSlip,
}: VisitProgressTrackerProps) {
  const activeIdx = resolveStageIndex(appointment, relatedPrescription);
  const progressRatio = (activeIdx / (STAGES.length - 1)) * 100;

  const liveCaption =
    appointment.status === 'BOOKED'
      ? `Scheduled for ${appointment.appointmentDate} at ${appointment.startTime}. Present your USTED Campus ID at reception upon arrival.`
      : appointment.status === 'CHECKED_IN'
      ? `Checked in at reception${appointment.queuePosition ? ` · Current Queue Position #${appointment.queuePosition}` : ''}. Please wait to be summoned by ${appointment.doctor?.fullName || 'your clinician'}.`
      : appointment.status === 'IN_CONSULTATION'
      ? `Currently in consultation with ${appointment.doctor?.fullName || 'your clinician'}.`
      : relatedPrescription
      ? `Consultation completed · Prescription ${relatedPrescription.prescriptionNumber} is ${formatStatusLabel(relatedPrescription.status)}.`
      : `Visit completed with ${appointment.doctor?.fullName || 'your clinician'}. Your clinical summary is available in Medical History.`;

  return (
    <section
      aria-label="Live clinic visit tracker"
      className="bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 shadow-[0_1px_2px_rgba(25,25,25,0.04)] p-5 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#191919]/10 dark:border-stone-800">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
            Live Visit Status Tracker
          </p>
          <h2 className="mt-1 text-base sm:text-lg font-semibold text-[#191919] dark:text-stone-100">
            {appointment.appointmentNumber} · {appointment.doctor?.fullName || 'USTED Clinician'}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#191919]/70 dark:text-stone-300 leading-relaxed">
            {liveCaption}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {appointment.queuePosition && appointment.status === 'CHECKED_IN' && (
            <span className="font-mono text-xs font-bold tabular-nums px-2.5 py-1.5 rounded-md bg-[#8c003b]/10 dark:bg-[#8c003b]/35 text-[#8c003b] dark:text-[#ffc712]">
              Queue #{appointment.queuePosition}
            </span>
          )}
          <button
            type="button"
            onClick={() => onPrintSlip(appointment)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-[#191919] dark:text-stone-100 border border-[#191919]/20 dark:border-stone-700 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Slip
          </button>
        </div>
      </div>

      {/* Horizontal Progress Rail & 4 Stages */}
      <div className="mt-5">
        <div className="relative h-1.5 w-full rounded-full bg-[#191919]/10 dark:bg-stone-800 overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${Math.max(8, progressRatio)}%` }}
            transition={{ duration: 0.45, ease: CLINICAL_EASE }}
            className="h-full rounded-full bg-gradient-to-r from-[#8c003b] to-[#dd9933]"
          />
        </div>

        <ol className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {STAGES.map((stage, idx) => {
            const isComplete = idx < activeIdx;
            const isCurrent = idx === activeIdx;
            return (
              <li
                key={stage.key}
                className={`rounded-lg border px-3.5 py-3 transition-colors ${
                  isCurrent
                    ? 'border-[#8c003b] dark:border-[#ffc712] bg-[#8c003b]/[0.04] dark:bg-[#8c003b]/20'
                    : isComplete
                    ? 'border-emerald-700/25 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-[#191919]/10 dark:border-stone-800 bg-[#faf9f7] dark:bg-stone-950/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      isCurrent
                        ? 'text-[#8c003b] dark:text-[#ffc712]'
                        : isComplete
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-[#191919]/40 dark:text-stone-500'
                    }`}
                  >
                    {stage.number}
                  </span>
                  {isComplete ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : isCurrent ? (
                    <span className="text-[11px] font-semibold text-[#8c003b] dark:text-[#ffc712]">
                      Active
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#191919]/40 dark:text-stone-500">
                      Pending
                    </span>
                  )}
                </div>
                <p
                  className={`mt-1.5 text-xs sm:text-sm font-semibold ${
                    isCurrent || isComplete
                      ? 'text-[#191919] dark:text-stone-100'
                      : 'text-[#191919]/55 dark:text-stone-400'
                  }`}
                >
                  {stage.label}
                </p>
                <p className="mt-0.5 text-[11px] text-[#191919]/60 dark:text-stone-400">
                  {stage.key === 'CHECKED_IN' && appointment.queuePosition
                    ? `Queue #${appointment.queuePosition}`
                    : stage.key === 'COMPLETED' && relatedPrescription
                    ? formatStatusLabel(relatedPrescription.status)
                    : stage.detail}
                </p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
