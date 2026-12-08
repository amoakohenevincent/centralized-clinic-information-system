import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CLINICAL_EASE } from '../components/MotionPrimitives';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  tone: ToastTone;
  title?: string;
  message: string;
}

interface ToastContextValue {
  pushToast: (tone: ToastTone, message: string, title?: string) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (tone: ToastTone, message: string, title?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, title, message }]);
      window.setTimeout(() => {
        dismiss(id);
      }, 4500);
    },
    [dismiss]
  );

  const success = useCallback(
    (message: string, title?: string) => pushToast('success', message, title),
    [pushToast]
  );
  const error = useCallback(
    (message: string, title?: string) => pushToast('error', message, title),
    [pushToast]
  );
  const info = useCallback(
    (message: string, title?: string) => pushToast('info', message, title),
    [pushToast]
  );

  return (
    <ToastContext.Provider value={{ pushToast, success, error, info }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="print:hidden fixed bottom-4 right-4 left-4 sm:left-auto z-[70] flex flex-col gap-2.5 sm:w-[380px] pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((item) => {
            const toneStyles =
              item.tone === 'success'
                ? 'border-emerald-600/30 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100'
                : item.tone === 'error'
                ? 'border-[#8c003b]/40 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100'
                : 'border-[#dd9933]/40 bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100';

            const iconEl =
              item.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : item.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 text-[#8c003b] dark:text-rose-400 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-[#b45309] dark:text-[#ffc712] shrink-0 mt-0.5" />
              );

            const barColor =
              item.tone === 'success'
                ? 'bg-emerald-600'
                : item.tone === 'error'
                ? 'bg-[#8c003b]'
                : 'bg-[#dd9933]';

            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.96 }}
                transition={{ duration: 0.22, ease: CLINICAL_EASE }}
                className={`pointer-events-auto relative overflow-hidden rounded-xl border shadow-lg ${toneStyles}`}
                role={item.tone === 'error' ? 'alert' : 'status'}
              >
                <div className="p-3.5 pr-9 flex items-start gap-2.5">
                  {iconEl}
                  <div className="min-w-0 text-xs leading-relaxed">
                    {item.title && (
                      <p className="font-semibold text-[#191919] dark:text-white mb-0.5">
                        {item.title}
                      </p>
                    )}
                    <p className="text-[#191919]/80 dark:text-stone-300">{item.message}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismiss(item.id)}
                    aria-label="Dismiss notification"
                    className="absolute top-2.5 right-2.5 p-1 rounded text-[#191919]/45 dark:text-stone-400 hover:text-[#191919] dark:hover:text-white transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <motion.div
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: 4.5, ease: 'linear' }}
                  style={{ transformOrigin: 'left center' }}
                  className={`h-0.5 w-full ${barColor}`}
                />
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
