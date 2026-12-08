import { AnimatePresence, motion } from 'motion/react';
import { CLINICAL_EASE } from './MotionPrimitives';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#191919]/55 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ccis-confirm-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.18, ease: CLINICAL_EASE }}
            className="w-full max-w-md bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/12 dark:border-stone-700 shadow-xl p-5 sm:p-6"
          >
            <h2
              id="ccis-confirm-title"
              className="font-display text-lg font-semibold tracking-tight text-[#191919] dark:text-stone-100"
            >
              {title}
            </h2>
            <p className="mt-2 text-sm text-[#191919]/70 dark:text-stone-300 leading-relaxed">
              {description}
            </p>
            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 sm:gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-md text-sm font-medium text-[#191919] dark:text-stone-200 bg-white dark:bg-stone-800 border border-[#191919]/20 dark:border-stone-700 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] active:scale-[0.98] transition-all duration-150 whitespace-nowrap"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onConfirm}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-md text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] active:scale-[0.98] transition-all duration-150 disabled:opacity-50 whitespace-nowrap"
              >
                {busy ? 'Processing...' : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
