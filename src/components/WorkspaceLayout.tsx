import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, LogOut, Menu, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from '../context/ThemeContext';
import { ROLE_LABELS } from '../types/ccis';
import { BrandMark } from './BrandMark';
import { CommandPalette, CommandPaletteItem } from './CommandPalette';
import { CLINICAL_EASE } from './MotionPrimitives';

export interface WorkspaceNavItem {
  id: string;
  label: string;
  count?: number;
}

export interface WorkspaceQuickAction {
  id: string;
  label: string;
  hint?: string;
  onSelect: () => void;
}

interface WorkspaceLayoutProps {
  workspaceTitle: string;
  navItems: WorkspaceNavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  topAction?: React.ReactNode;
  quickActions?: WorkspaceQuickAction[];
  children: React.ReactNode;
}

function getInitials(fullName?: string): string {
  if (!fullName) return 'UH';
  const parts = fullName
    .split(/\s+/)
    .filter((p) => p.length > 0 && !/^(dr|mr|mrs|ms|prof)\.?$/i.test(p));
  if (parts.length === 0) return fullName.slice(0, 2).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function WorkspaceLayout({
  workspaceTitle,
  navItems,
  activeTab,
  onSelectTab,
  topAction,
  quickActions = [],
  children,
}: WorkspaceLayoutProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleSignOut = async () => {
    setMobileMenuOpen(false);
    await logout();
    navigate('/login');
  };

  const commandItems = useMemo<CommandPaletteItem[]>(() => {
    const navCommands: CommandPaletteItem[] = navItems.map((item) => ({
      id: `nav-${item.id}`,
      label: item.label,
      section: 'Sections',
      hint: typeof item.count === 'number' ? `${item.count}` : 'Open tab',
      onSelect: () => {
        onSelectTab(item.id);
        setMobileMenuOpen(false);
      },
    }));

    const actionCommands: CommandPaletteItem[] = quickActions.map((act) => ({
      id: `act-${act.id}`,
      label: act.label,
      section: 'Quick Actions',
      hint: act.hint || 'Action',
      onSelect: act.onSelect,
    }));

    return [
      ...navCommands,
      ...actionCommands,
      {
        id: 'sign-out',
        label: 'Sign Out of USTED Health',
        section: 'Session',
        hint: 'Log out',
        onSelect: () => {
          void handleSignOut();
        },
      },
    ];
  }, [navItems, quickActions, onSelectTab]);

  const activeItem = navItems.find((item) => item.id === activeTab);
  const initials = getInitials(user?.fullName);

  const renderSidebarContent = (layoutPrefix: string) => (
    <>
      <div className="flex-1 overflow-y-auto">
        <div className="px-5 py-5 border-b border-white/12 bg-black/15 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark variant="light" className="w-10 h-10 shrink-0" />
            <div className="min-w-0">
              <p className="font-display text-base font-semibold tracking-tight text-white leading-tight truncate">
                USTED Health
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[#ffc712] truncate">
                {workspaceTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-white/85 hover:text-[#ffc712] hover:bg-white/10 active:scale-95 transition-all shrink-0"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="px-3 py-4 space-y-1" aria-label="Workspace sections">
          {navItems.map((item) => {
            const isActive = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`relative w-full flex items-center justify-between px-3.5 py-2.5 min-h-[42px] rounded-lg text-left text-sm transition-colors duration-150 ${
                  isActive
                    ? 'text-[#191919] font-semibold'
                    : 'text-white/88 font-medium hover:bg-white/10 hover:text-white'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={`${layoutPrefix}-active-tab`}
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-[#dd9933] shadow-sm"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 truncate">{item.label}</span>
                {typeof item.count === 'number' && (
                  <span
                    className={`relative z-10 ml-2 font-mono text-xs tabular-nums shrink-0 transition-colors ${
                      isActive ? 'text-[#191919] font-semibold' : 'text-[#ffc712]/90'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="px-4 py-4 border-t border-white/12 bg-black/15 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div
            aria-hidden="true"
            className="w-9 h-9 rounded-full bg-[#dd9933]/20 border border-[#ffc712]/40 text-[#ffc712] flex items-center justify-center text-xs font-bold tracking-tight shrink-0"
          >
            {initials}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{user?.fullName}</p>
            <p className="mt-0.5 text-[11px] text-white/75 truncate">
              {user ? ROLE_LABELS[user.role] : ''}
              {user?.staffId ? ` · ${user.staffId}` : ''}
              {user?.patientNumber ? ` · ${user.patientNumber}` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="mt-3.5 w-full inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[38px] rounded-md text-xs font-semibold text-[#ffc712] border border-[#ffc712]/40 hover:bg-[#dd9933] hover:text-[#191919] hover:border-[#dd9933] active:scale-[0.98] transition-all duration-150 whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          Sign Out
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-[#f7f6f4] dark:bg-stone-950 text-[#191919] dark:text-stone-100 flex flex-col lg:flex-row transition-colors duration-200">
      {/* Compact Sticky Mobile/Tablet Header Bar */}
      <header className="print:hidden lg:hidden sticky top-0 z-30 h-14 flex items-center justify-between gap-2 px-4 bg-gradient-to-r from-[#8c003b] to-[#730030] text-white border-b border-[#5c0026]/50 shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 -ml-1.5 rounded-md text-white hover:text-[#ffc712] hover:bg-white/10 active:scale-95 transition-all shrink-0"
            aria-expanded={mobileMenuOpen}
            aria-controls="ccis-mobile-drawer"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <BrandMark variant="light" className="w-8 h-8 shrink-0" />
          <span className="text-sm font-semibold tracking-tight truncate">
            {workspaceTitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open quick command palette"
            className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-white/25 text-white/90 hover:text-[#ffc712] hover:bg-white/10 active:scale-95 transition-all"
          >
            <Search className="w-4 h-4" />
          </button>
          <ThemeToggle variant="dark-bar" />
          <button
            type="button"
            onClick={handleSignOut}
            className="px-2.5 py-1.5 rounded-md text-xs font-semibold text-[#ffc712] border border-[#ffc712]/45 hover:bg-[#dd9933] hover:text-[#191919] hover:border-[#dd9933] active:scale-[0.98] transition-all duration-150 whitespace-nowrap shrink-0"
          >
            Sign Out
          </button>
        </div>
      </header>

      {/* Mobile/Tablet Slide-Over Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="print:hidden fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-[#191919]/55 backdrop-blur-[2px]"
              aria-hidden="true"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.aside
              id="ccis-mobile-drawer"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: CLINICAL_EASE }}
              className="relative z-10 w-[280px] max-w-[85vw] h-full bg-gradient-to-b from-[#8c003b] via-[#7a0033] to-[#630029] text-white flex flex-col border-r border-[#5c0026]/60 shadow-2xl"
              aria-label="Mobile workspace navigation"
            >
              {renderSidebarContent('mobile')}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Desktop Sticky Sidebar Navigation */}
      <aside className="print:hidden hidden lg:flex lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-gradient-to-b from-[#8c003b] via-[#7a0033] to-[#630029] text-white flex-col border-r border-[#5c0026]/60">
        {renderSidebarContent('desktop')}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#f7f6f4] dark:bg-stone-950 overflow-x-clip">
        {/* Desktop Header */}
        <header className="print:hidden hidden lg:flex items-center justify-between gap-4 px-8 py-3.5 border-b border-[#191919]/10 dark:border-stone-800 bg-white/95 dark:bg-stone-900/95 backdrop-blur-sm sticky top-0 z-20">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
            <span className="text-[#191919]/55 dark:text-stone-400 font-medium truncate">
              {workspaceTitle}
            </span>
            <ChevronRight
              className="w-3.5 h-3.5 text-[#191919]/35 dark:text-stone-600 shrink-0"
              aria-hidden="true"
            />
            <motion.span
              key={activeTab}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: CLINICAL_EASE }}
              className="text-[#8c003b] dark:text-[#ffc712] font-semibold truncate"
            >
              {activeItem?.label}
            </motion.span>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-md border border-[#191919]/15 dark:border-stone-700 bg-[#f7f6f4] dark:bg-stone-950 text-xs text-[#191919]/65 dark:text-stone-300 hover:border-[#8c003b]/45 dark:hover:border-[#ffc712]/50 hover:text-[#191919] dark:hover:text-white transition-colors"
              aria-label="Open quick command palette"
            >
              <Search className="w-3.5 h-3.5 text-[#8c003b] dark:text-[#ffc712]" />
              <span>Quick jump</span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-stone-800 border border-[#191919]/12 dark:border-stone-700 text-[#191919]/60 dark:text-stone-400">
                Ctrl K
              </kbd>
            </button>
            <ThemeToggle />
            {topAction}
            <div className="h-5 w-px bg-[#191919]/12 dark:bg-stone-800" aria-hidden="true" />
            <div className="flex items-center gap-2.5">
              <div
                aria-hidden="true"
                className="w-8 h-8 rounded-full bg-[#8c003b]/10 dark:bg-[#8c003b]/35 text-[#8c003b] dark:text-[#ffc712] flex items-center justify-center text-xs font-bold"
              >
                {initials}
              </div>
              <div className="text-right leading-tight">
                <p className="text-xs font-semibold text-[#191919] dark:text-stone-100 whitespace-nowrap">
                  {user?.fullName}
                </p>
                <p className="text-[11px] text-[#191919]/55 dark:text-stone-400 whitespace-nowrap">
                  {user ? ROLE_LABELS[user.role] : ''}
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Mobile/Tablet Contextual Sub-Bar */}
        <div className="print:hidden lg:hidden flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-[#191919]/10 dark:border-stone-800 bg-white dark:bg-stone-900">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs min-w-0">
            <span className="text-[#191919]/55 dark:text-stone-400 truncate">
              {workspaceTitle}
            </span>
            <ChevronRight
              className="w-3.5 h-3.5 text-[#191919]/35 dark:text-stone-600 shrink-0"
              aria-hidden="true"
            />
            <span className="text-[#8c003b] dark:text-[#ffc712] font-semibold truncate">
              {activeItem?.label}
            </span>
          </nav>
          {topAction && <div className="shrink-0">{topAction}</div>}
        </div>

        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 lg:py-8 max-w-[1440px] w-full mx-auto">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: CLINICAL_EASE }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        workspaceTitle={workspaceTitle}
        items={commandItems}
      />
    </div>
  );
}
