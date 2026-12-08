import { Printer, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { BrandMark } from './BrandMark';
import { CLINICAL_EASE } from './MotionPrimitives';

export interface PrintableSlipField {
  label: string;
  value: string;
  mono?: boolean;
}

export interface PrintableSlipItem {
  primary: string;
  secondary?: string;
  right?: string;
}

export interface PrintableSlipData {
  documentType: string;
  referenceNumber: string;
  issuedAt: string;
  fields: PrintableSlipField[];
  itemsHeading?: string;
  items?: PrintableSlipItem[];
  footerNote?: string;
}

interface PrintableSlipModalProps {
  slip: PrintableSlipData | null;
  onClose: () => void;
}

export function PrintableSlipModal({ slip, onClose }: PrintableSlipModalProps) {
  return (
    <AnimatePresence>
      {slip && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191919]/60 backdrop-blur-[2px] p-4 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0"
          role="dialog"
          aria-modal="true"
          aria-labelledby="usted-slip-title"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.2, ease: CLINICAL_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="usted-print-sheet w-full max-w-2xl rounded-xl border border-[#191919]/15 dark:border-stone-700 bg-white text-[#191919] shadow-2xl overflow-hidden print:shadow-none print:border-0 print:rounded-none print:max-w-none"
          >
            {/* Top Modal Action Bar (Hidden in Print) */}
            <div className="print:hidden flex items-center justify-between px-5 py-3 bg-[#f7f6f4] dark:bg-stone-900 border-b border-[#191919]/10 dark:border-stone-800">
              <p className="text-xs font-semibold text-[#191919]/70 dark:text-stone-300">
                USTED Clinic Slip Preview
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold text-white bg-[#8c003b] hover:bg-[#730030] active:scale-[0.98] transition-all"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close slip preview"
                  className="p-1.5 rounded-md text-[#191919]/60 dark:text-stone-400 hover:text-[#191919] dark:hover:text-white transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Official USTED Print Sheet */}
            <div className="p-6 sm:p-8 bg-white text-[#191919]">
              <div className="flex items-start justify-between gap-4 pb-5 border-b-2 border-[#8c003b]">
                <div className="flex items-center gap-3.5">
                  <BrandMark variant="maroon" className="w-12 h-12 shrink-0" />
                  <div>
                    <p className="text-[11px] font-bold tracking-wide text-[#8c003b]">
                      UNIVERSITY OF SKILLS TRAINING AND ENTREPRENEURIAL DEVELOPMENT (USTED)
                    </p>
                    <h2 id="usted-slip-title" className="font-display text-xl font-bold text-[#191919] mt-0.5">
                      {slip.documentType}
                    </h2>
                    <p className="text-xs text-[#191919]/65">
                      Directorate of University Health Services · Kumasi (Tanoso) &amp; Asante-Mampong
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] text-[#191919]/55">Reference No.</p>
                  <p className="font-mono text-sm font-bold text-[#8c003b] tabular-nums">
                    {slip.referenceNumber}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#191919]/60 tabular-nums">
                    {slip.issuedAt}
                  </p>
                </div>
              </div>

              <dl className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 text-sm">
                {slip.fields.map((field) => (
                  <div key={field.label} className="pb-2 border-b border-[#191919]/10">
                    <dt className="text-[11px] font-semibold text-[#191919]/55">{field.label}</dt>
                    <dd
                      className={`mt-0.5 text-[#191919] font-medium ${
                        field.mono ? 'font-mono tabular-nums text-xs sm:text-sm' : ''
                      }`}
                    >
                      {field.value}
                    </dd>
                  </div>
                ))}
              </dl>

              {slip.items && slip.items.length > 0 && (
                <div className="mt-6">
                  {slip.itemsHeading && (
                    <h3 className="text-xs font-bold text-[#8c003b] pb-2 border-b border-[#dd9933]">
                      {slip.itemsHeading}
                    </h3>
                  )}
                  <div className="mt-2 divide-y divide-[#191919]/10">
                    {slip.items.map((item, idx) => (
                      <div key={idx} className="py-2.5 flex items-start justify-between gap-4 text-sm">
                        <div>
                          <p className="font-semibold text-[#191919]">{item.primary}</p>
                          {item.secondary && (
                            <p className="text-xs text-[#191919]/65 mt-0.5">{item.secondary}</p>
                          )}
                        </div>
                        {item.right && (
                          <span className="font-mono text-xs font-semibold text-[#8c003b] tabular-nums shrink-0">
                            {item.right}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-7 pt-4 border-t border-[#191919]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#191919]/60">
                <p>
                  {slip.footerNote ||
                    'Present this slip together with your USTED Student or Staff ID at the clinic front desk or dispensary.'}
                </p>
                <p className="font-mono shrink-0">+233 50 161 3076</p>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
