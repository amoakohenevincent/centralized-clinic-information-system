import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Moon, Search, Sun, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CLINICAL_EASE } from './MotionPrimitives';
import { useTheme } from '../context/ThemeContext';

export interface CommandPaletteItem {
  id: string;
  label: string;
  section: string;
  hint?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  workspaceTitle: string;
  items: CommandPaletteItem[];
}

export function CommandPalette({
  open,
  onClose,
  workspaceTitle,
  items,
}: CommandPaletteProps) {
  const { isDark, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const allItems = useMemo<CommandPaletteItem[]>(() => {
    return [
      ...items,
      {
        id: 'toggle-theme',
        label: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        section: 'Preferences',
        hint: 'Theme',
        onSelect: () => {
          toggleTheme();
        },
      },
    ];
  }, [items, isDark, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q))
    );
  }, [allItems, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, selectedIndex, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="print:hidden fixed inset-0 z-[60] flex items-start justify-center bg-[#191919]/55 backdrop-blur-[2px] p-4 pt-[12vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Quick command palette"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.18, ease: CLINICAL_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-[#191919]/15 dark:border-stone-700 bg-white dark:bg-stone-900 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#191919]/10 dark:border-stone-800">
              <Search className="w-4 h-4 text-[#8c003b] dark:text-[#ffc712] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Jump to a ${workspaceTitle} section or action...`}
                className="flex-1 bg-transparent text-sm text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/45 dark:placeholder:text-stone-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close command palette"
                className="p-1 rounded text-[#191919]/50 dark:text-stone-400 hover:text-[#191919] dark:hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[340px] overflow-y-auto py-2">
              {filtered.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-[#191919]/55 dark:text-stone-400">
                  No matching commands for “{query}”.
                </p>
              ) : (
                filtered.map((item, idx) => {
                  const active = idx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left text-sm transition-colors ${
                        active
                          ? 'bg-[#8c003b]/10 dark:bg-[#8c003b]/35 text-[#8c003b] dark:text-[#ffc712]'
                          : 'text-[#191919] dark:text-stone-200 hover:bg-[#f7f6f4] dark:hover:bg-stone-800/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.id === 'toggle-theme' &&
                          (isDark ? (
                            <Sun className="w-4 h-4 shrink-0" />
                          ) : (
                            <Moon className="w-4 h-4 shrink-0" />
                          ))}
                        <span className="font-medium truncate">{item.label}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-xs">
                        <span className="text-[#191919]/50 dark:text-stone-400">
                          {item.hint || item.section}
                        </span>
                        {active && <CornerDownLeft className="w-3.5 h-3.5 opacity-70" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-4 py-2.5 border-t border-[#191919]/10 dark:border-stone-800 bg-[#f7f6f4] dark:bg-stone-950/60 flex items-center justify-between text-[11px] text-[#191919]/55 dark:text-stone-400">
              <span>Use ↑ ↓ to navigate · Enter to open</span>
              <span className="font-mono">ESC to close</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
