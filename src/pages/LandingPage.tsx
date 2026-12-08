import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Menu, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from '../context/ThemeContext';
import { ROLE_HOME_PATH } from '../types/ccis';
import { BrandMark, ResilientImage } from '../components/BrandMark';
import { CLINICAL_EASE, Reveal, StaggerGroup, StaggerItem } from '../components/MotionPrimitives';
import { HeroCinematicReel } from '../components/HeroCinematicReel';
import { Tilt3DCard } from '../components/Tilt3DCard';

const ClinicCare3DScene = lazy(() =>
  import('../components/ClinicCare3DScene').then((m) => ({ default: m.ClinicCare3DScene }))
);

const VISIT_STEPS = [
  {
    step: '01',
    title: 'Book Your Slot',
    body: 'Sign in with your USTED Campus ID to choose a clinician and 30-minute time window, with instant SMS confirmation.',
    highlight: 'Instant SMS confirmation sent to your Ghanaian mobile number.',
  },
  {
    step: '02',
    title: 'Check In at Reception',
    body: 'Present your Campus ID at the front desk to receive your queue position and alert your assigned clinician.',
    highlight: 'Real-time queue number eliminates paper folder delays.',
  },
  {
    step: '03',
    title: 'See Your Clinician',
    body: 'Your doctor records vital signs, reviews your history, updates your care plan, and submits any prescriptions electronically.',
    highlight: 'Vitals, ICD-10 diagnosis, and prescriptions recorded in one visit.',
  },
  {
    step: '04',
    title: 'Collect Medication',
    body: 'Once prepared by the USTED campus pharmacy, you receive an SMS notice to collect your medicines with your Campus ID.',
    highlight: 'Pharmacy dispensary verifies stock before notifying you to collect.',
  },
];

export function LandingPage() {
  const { isAuthenticated, user } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeJourneyStep, setActiveJourneyStep] = useState(0);
  const [journeyPaused, setJourneyPaused] = useState(false);
  const [mount3DScene, setMount3DScene] = useState(false);
  const sceneAnchorRef = useRef<HTMLDivElement | null>(null);
  const portalTarget = isAuthenticated && user ? ROLE_HOME_PATH[user.role] : '/login';

  // Defer downloading & initializing Three.js until user scrolls close to the 3D showcase
  useEffect(() => {
    const el = sceneAnchorRef.current;
    if (!el || mount3DScene) return;
    if (typeof IntersectionObserver === 'undefined') {
      setMount3DScene(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setMount3DScene(true);
          observer.disconnect();
        }
      },
      { rootMargin: '280px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [mount3DScene]);

  useEffect(() => {
    if (journeyPaused || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setActiveJourneyStep((prev) => (prev + 1) % VISIT_STEPS.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [journeyPaused, prefersReducedMotion]);

  return (
    <div className="min-h-screen bg-white dark:bg-[#141212] text-[#191919] dark:text-stone-100 flex flex-col transition-colors duration-200">
      {/* 3-Zone Institutional Top Bar */}
      <header className="w-full sticky top-0 z-30 border-b border-[#191919]/10 dark:border-stone-800 bg-white/95 dark:bg-[#141212]/95 backdrop-blur-sm">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-sm sm:text-base font-bold tracking-tight text-[#8c003b] dark:text-[#ffc712] whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
          >
            <BrandMark variant="maroon" className="w-10 h-10 shrink-0" />
            <span>USTED Health Services</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#191919]/75 dark:text-stone-300">
            <a
              href="#care-3d"
              className="nav-underline hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors whitespace-nowrap shrink-0"
            >
              3D Model
            </a>
            <a
              href="#services"
              className="nav-underline hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors whitespace-nowrap shrink-0"
            >
              Services
            </a>
            <a
              href="#campuses"
              className="nav-underline hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors whitespace-nowrap shrink-0"
            >
              Campuses
            </a>
            <a
              href="#visit-guide"
              className="nav-underline hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors whitespace-nowrap shrink-0"
            >
              Visit Guide
            </a>
            <Link
              to="/register"
              className="nav-underline hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors whitespace-nowrap shrink-0"
            >
              Register
            </Link>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={portalTarget}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] active:scale-[0.98] rounded-md transition-all duration-150 whitespace-nowrap shrink-0"
            >
              {isAuthenticated ? 'Open Portal' : 'Sign In'}
            </Link>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              className="md:hidden p-2 rounded-md text-[#191919] dark:text-stone-200 hover:text-[#8c003b] dark:hover:text-[#ffc712] hover:bg-[#8c003b]/5 dark:hover:bg-white/10 active:scale-95 transition-all duration-150 shrink-0"
              aria-expanded={mobileNavOpen}
              aria-controls="landing-mobile-nav"
              aria-label={mobileNavOpen ? 'Close menu' : 'Open menu'}
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        <AnimatePresence>
          {mobileNavOpen && (
            <motion.nav
              id="landing-mobile-nav"
              aria-label="Mobile navigation"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: CLINICAL_EASE }}
              className="md:hidden border-t border-[#191919]/10 dark:border-stone-800 bg-white dark:bg-stone-900 px-4 py-3 flex flex-col divide-y divide-[#191919]/10 dark:divide-stone-800 text-sm font-medium shadow-md"
            >
              <a
                href="#care-3d"
                onClick={() => setMobileNavOpen(false)}
                className="py-3 text-[#191919] dark:text-stone-200 hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors"
              >
                3D Model
              </a>
              <a
                href="#services"
                onClick={() => setMobileNavOpen(false)}
                className="py-3 text-[#191919] dark:text-stone-200 hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors"
              >
                Services
              </a>
              <a
                href="#campuses"
                onClick={() => setMobileNavOpen(false)}
                className="py-3 text-[#191919] dark:text-stone-200 hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors"
              >
                Campuses
              </a>
              <a
                href="#visit-guide"
                onClick={() => setMobileNavOpen(false)}
                className="py-3 text-[#191919] dark:text-stone-200 hover:text-[#8c003b] dark:hover:text-[#ffc712] transition-colors"
              >
                Visit Guide
              </a>
              <Link
                to="/register"
                onClick={() => setMobileNavOpen(false)}
                className="py-3 text-[#8c003b] dark:text-[#ffc712] font-semibold"
              >
                Patient Registration
              </Link>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <main className="flex-1">
        {/* Editorial Hero Section */}
        <section className="border-b border-[#191919]/10 dark:border-stone-800 bg-white dark:bg-[#141212]">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between min-w-0 py-1">
              <div>
                <motion.p
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.38, ease: CLINICAL_EASE }}
                  className="text-xs sm:text-sm font-semibold text-[#8c003b] dark:text-[#ffc712]"
                >
                  University of Skills Training and Entrepreneurial Development
                </motion.p>
                <motion.h1
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.46, delay: 0.06, ease: CLINICAL_EASE }}
                  className="font-display mt-3 sm:mt-4 text-3xl sm:text-4xl lg:text-[3.15rem] font-bold tracking-tight text-[#191919] dark:text-stone-50 leading-[1.1] text-balance"
                >
                  Coordinated campus healthcare for USTED students and staff.
                </motion.h1>
                <motion.p
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.44, delay: 0.12, ease: CLINICAL_EASE }}
                  className="mt-5 text-sm sm:text-base text-[#191919]/70 dark:text-stone-300 leading-relaxed max-w-xl"
                >
                  Book outpatient consultations online across our Kumasi (Tanoso) and Asante-Mampong
                  campus clinics, check in faster at reception, review authorized medical summaries,
                  and receive SMS alerts when prescriptions are ready for collection.
                </motion.p>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.44, delay: 0.18, ease: CLINICAL_EASE }}
                className="mt-8 sm:mt-10 space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                  <Link
                    to={portalTarget}
                    className="group inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] active:scale-[0.98] rounded-md transition-all duration-200 whitespace-nowrap shadow-[0_1px_2px_rgba(140,0,59,0.2)] hover:shadow-[0_6px_18px_-6px_rgba(140,0,59,0.45)]"
                  >
                    <span>{isAuthenticated ? 'Open Your Dashboard' : 'Sign In to Clinic Portal'}</span>
                    <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
                  </Link>
                  <Link
                    to="/register"
                    className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-[#191919] dark:text-stone-100 border border-[#191919]/20 dark:border-stone-700 hover:border-[#8c003b] dark:hover:border-[#ffc712] hover:text-[#8c003b] dark:hover:text-[#ffc712] active:scale-[0.98] rounded-md transition-all duration-200 whitespace-nowrap"
                  >
                    New Student / Staff Registration
                  </Link>
                </div>

                <div className="pt-5 border-t border-[#191919]/10 dark:border-stone-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#191919]/65 dark:text-stone-400">
                  <span>Kumasi (Tanoso) &amp; Asante-Mampong</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Mon–Fri 08:00–17:00</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#8c003b] dark:text-[#ffc712] font-semibold">
                    +233 50 161 3076
                  </span>
                </div>
              </motion.div>
            </div>

            {/* Cinematic Video-Style Campus Showcase Reel */}
            <HeroCinematicReel />
          </div>

          {/* Full-Width Key Clinic Facts Strip */}
          <div className="border-t border-[#191919]/10 dark:border-stone-800 bg-[#f7f6f4] dark:bg-stone-900/70">
            <StaggerGroup
              stagger={0.05}
              className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8"
            >
              <StaggerItem>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#8c003b] dark:text-[#ffc712]">
                  2 Campuses
                </p>
                <p className="mt-1 text-xs text-[#191919]/70 dark:text-stone-400">
                  Kumasi (Tanoso) &amp; Asante-Mampong clinics
                </p>
              </StaggerItem>
              <StaggerItem>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#191919] dark:text-stone-100">
                  15 Beds
                </p>
                <p className="mt-1 text-xs text-[#191919]/70 dark:text-stone-400">
                  Inpatient &amp; observation care at Mampong
                </p>
              </StaggerItem>
              <StaggerItem>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#191919] dark:text-stone-100">
                  30 Min
                </p>
                <p className="mt-1 text-xs text-[#191919]/70 dark:text-stone-400">
                  Structured online consultation booking slots
                </p>
              </StaggerItem>
              <StaggerItem>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#8c003b] dark:text-[#ffc712]">
                  SMS Alerts
                </p>
                <p className="mt-1 text-xs text-[#191919]/70 dark:text-stone-400">
                  Automated booking, queue, and pickup notices
                </p>
              </StaggerItem>
            </StaggerGroup>
          </div>
        </section>

        {/* Interactive 3D Connected Care Architecture Showcase */}
        <section
          id="care-3d"
          className="scroll-mt-16 border-b border-[#191919]/10 dark:border-stone-800 bg-[#f7f6f4] dark:bg-stone-950/60"
        >
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
            <Reveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                  Interactive 3D Architecture
                </p>
                <h2 className="font-display mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#191919] dark:text-stone-50 text-balance">
                  Explore how USTED departments connect in real time.
                </h2>
                <p className="mt-3 text-sm sm:text-base text-[#191919]/70 dark:text-stone-300 leading-relaxed">
                  Rotate the 3D clinical care model, inspect each stage from student booking to
                  campus pharmacy dispensing, or expand the synchronized care rings to see live data
                  flow across roles.
                </p>
              </div>
              <p className="text-xs font-mono text-[#191919]/55 dark:text-stone-400 shrink-0">
                Drag to orbit · Scroll to zoom · Select stages below
              </p>
            </Reveal>

            <Reveal delay={0.08} className="mt-8 sm:mt-10">
              <div ref={sceneAnchorRef}>
                {mount3DScene ? (
                  <Suspense
                    fallback={
                      <div className="w-full h-[460px] sm:h-[540px] lg:h-[580px] rounded-xl border border-[#191919]/12 dark:border-stone-800 bg-[#f4f1ee] dark:bg-[#161213] flex items-center justify-center">
                        <div className="flex flex-col items-center gap-3">
                          <div className="w-7 h-7 rounded-full border-2 border-[#8c003b]/20 dark:border-[#ffc712]/25 border-t-[#8c003b] dark:border-t-[#ffc712] animate-spin" />
                          <p className="text-xs font-mono text-[#191919]/60 dark:text-stone-400">
                            Preparing interactive 3D clinical model…
                          </p>
                        </div>
                      </div>
                    }
                  >
                    <ClinicCare3DScene />
                  </Suspense>
                ) : (
                  <div className="w-full h-[460px] sm:h-[540px] lg:h-[580px] rounded-xl border border-[#191919]/12 dark:border-stone-800 bg-[#f4f1ee] dark:bg-[#161213] flex items-center justify-center">
                    <p className="text-xs font-mono text-[#191919]/55 dark:text-stone-400">
                      Interactive 3D Clinical Care Architecture
                    </p>
                  </div>
                )}
              </div>
            </Reveal>
          </div>
        </section>

        {/* Editorial Clinic Services Section */}
        <section id="services" className="scroll-mt-16 border-b border-[#191919]/10 dark:border-stone-800 bg-white dark:bg-[#141212]">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
            <Reveal className="max-w-2xl">
              <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                Clinical Operations
              </p>
              <h2 className="font-display mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#191919] dark:text-stone-50 text-balance">
                Integrated outpatient care, consultations, and campus pharmacy.
              </h2>
              <p className="mt-3 text-sm sm:text-base text-[#191919]/70 dark:text-stone-300 leading-relaxed">
                Every stage of a campus clinic visit—from registration and front-desk check-in to
                clinical notes and dispensing—works in one connected workflow.
              </p>
            </Reveal>

            {/* Asymmetric Visual Editorial Grid */}
            <StaggerGroup
              stagger={0.07}
              className="mt-10 sm:mt-12 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8"
            >
              {/* Feature 1: Primary Care with Photography */}
              <StaggerItem className="lg:col-span-6 flex">
                <Tilt3DCard className="w-full flex" maxTiltDeg={4}>
                  <article className="group w-full rounded-xl border border-[#191919]/10 dark:border-stone-800 overflow-hidden bg-white dark:bg-stone-900 flex flex-col transition-all duration-300 hover:border-[#8c003b]/30 dark:hover:border-[#ffc712]/40 hover:shadow-[0_12px_30px_-16px_rgba(140,0,59,0.22)]">
                    <div className="aspect-[4/3] w-full overflow-hidden bg-[#f7f6f4] dark:bg-stone-950">
                      <ResilientImage
                        src="/src/assets/images/usted_clinical_care_1796676590277.jpg"
                        alt="USTED medical doctor consulting with a student patient"
                        fallbackTitle="Outpatient Clinical Consultations"
                        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-6 sm:p-7 flex-1 flex flex-col justify-between">
                      <div>
                        <p className="text-xs font-mono font-semibold text-[#8c003b] dark:text-[#ffc712]">
                          01. Primary Care &amp; Consultations
                        </p>
                        <h3 className="mt-2 text-lg sm:text-xl font-bold text-[#191919] dark:text-stone-100">
                          Digital Medical Records &amp; Freshers Screening
                        </h3>
                        <p className="mt-2.5 text-sm text-[#191919]/70 dark:text-stone-300 leading-relaxed">
                          Clinicians review complete patient history, allergies, and recorded vital
                          signs before documenting structured consultation notes and follow-up plans
                          for continuity of care.
                        </p>
                      </div>
                    </div>
                  </article>
                </Tilt3DCard>
              </StaggerItem>

              {/* Feature 2: Campus Pharmacy with Photography */}
              <StaggerItem className="lg:col-span-6 flex">
                <Tilt3DCard className="w-full flex" maxTiltDeg={4}>
                  <article className="group w-full rounded-xl border border-[#191919]/10 dark:border-stone-800 overflow-hidden bg-white dark:bg-stone-900 flex flex-col transition-all duration-300 hover:border-[#8c003b]/30 dark:hover:border-[#ffc712]/40 hover:shadow-[0_12px_30px_-16px_rgba(140,0,59,0.22)]">
                    <div className="aspect-[4/3] w-full overflow-hidden bg-[#f7f6f4] dark:bg-stone-950">
                      <ResilientImage
                        src="/src/assets/images/usted_campus_pharmacy_1796676590875.jpg"
                        alt="USTED campus pharmacist verifying an electronic prescription"
                        fallbackTitle="USTED Campus Pharmacy Dispensary"
                        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-6 sm:p-7 flex-1 flex flex-col justify-between">
                      <div>
                        <p className="text-xs font-mono font-semibold text-[#8c003b] dark:text-[#ffc712]">
                          02. Campus Dispensary
                        </p>
                        <h3 className="mt-2 text-lg sm:text-xl font-bold text-[#191919] dark:text-stone-100">
                          Direct Electronic Prescriptions &amp; Stock Verification
                        </h3>
                        <p className="mt-2.5 text-sm text-[#191919]/70 dark:text-stone-300 leading-relaxed">
                          Prescriptions flow immediately from the consulting room to the dispensary
                          queue, allowing pharmacists to verify availability, record dispensing, and
                          notify students once medication is ready.
                        </p>
                      </div>
                    </div>
                  </article>
                </Tilt3DCard>
              </StaggerItem>

              {/* Secondary Capabilities Row */}
              <StaggerItem className="lg:col-span-6 flex">
                <Tilt3DCard className="w-full flex" maxTiltDeg={4}>
                  <article className="w-full rounded-xl border border-[#191919]/10 dark:border-stone-800 bg-[#f7f6f4] dark:bg-stone-900/70 p-6 sm:p-7 transition-all duration-200 hover:border-[#8c003b]/30 dark:hover:border-[#ffc712]/40 hover:bg-white dark:hover:bg-stone-900 hover:shadow-[0_10px_24px_-16px_rgba(25,25,25,0.18)]">
                    <p className="text-xs font-mono font-semibold text-[#8c003b] dark:text-[#ffc712]">
                      03. Appointments &amp; Triage
                    </p>
                    <h3 className="mt-2 text-lg font-bold text-[#191919] dark:text-stone-100">
                      Scheduled Booking &amp; Live Front-Desk Queueing
                    </h3>
                    <p className="mt-2 text-sm text-[#191919]/70 dark:text-stone-300 leading-relaxed">
                      Students and staff book available 30-minute consultation windows ahead of time,
                      while walk-in visitors are registered and checked into an organized queue with
                      minimal waiting.
                    </p>
                  </article>
                </Tilt3DCard>
              </StaggerItem>

              <StaggerItem className="lg:col-span-6 flex">
                <Tilt3DCard className="w-full flex" maxTiltDeg={4}>
                  <article className="w-full rounded-xl border border-[#191919]/10 dark:border-stone-800 bg-[#f7f6f4] dark:bg-stone-900/70 p-6 sm:p-7 transition-all duration-200 hover:border-[#8c003b]/30 dark:hover:border-[#ffc712]/40 hover:bg-white dark:hover:bg-stone-900 hover:shadow-[0_10px_24px_-16px_rgba(25,25,25,0.18)]">
                    <p className="text-xs font-mono font-semibold text-[#8c003b] dark:text-[#ffc712]">
                      04. Patient Self-Service
                    </p>
                    <h3 className="mt-2 text-lg font-bold text-[#191919] dark:text-stone-100">
                      Authorized Summaries &amp; Mobile SMS Updates
                    </h3>
                    <p className="mt-2 text-sm text-[#191919]/70 dark:text-stone-300 leading-relaxed">
                      Review upcoming appointments, keep emergency contact details up to date, track
                      prescription readiness, and receive privacy-safe SMS reminders on any Ghanaian
                      mobile network.
                    </p>
                  </article>
                </Tilt3DCard>
              </StaggerItem>
            </StaggerGroup>
          </div>
        </section>

        {/* USTED Campuses Health Facilities */}
        <section id="campuses" className="scroll-mt-16 border-b border-[#191919]/10 dark:border-stone-800 bg-[#f7f6f4] dark:bg-stone-900/50">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
            <Reveal className="max-w-2xl">
              <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                Locations &amp; Contact
              </p>
              <h2 className="font-display mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#191919] dark:text-stone-50">
                USTED Campus Health Facilities
              </h2>
              <p className="mt-2 text-sm text-[#191919]/70 dark:text-stone-300">
                Primary healthcare and dispensary services operate across both USTED campuses in
                the Ashanti Region of Ghana.
              </p>
            </Reveal>

            <StaggerGroup
              stagger={0.08}
              className="mt-8 sm:mt-10 grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8"
            >
              <StaggerItem className="flex">
                <Tilt3DCard className="w-full flex" maxTiltDeg={4}>
                  <div className="w-full bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-6 sm:p-7 flex flex-col justify-between gap-5 transition-all duration-200 hover:border-[#8c003b]/30 dark:hover:border-[#ffc712]/40 hover:shadow-[0_12px_28px_-16px_rgba(140,0,59,0.2)]">
                    <div>
                      <p className="text-xs font-semibold text-[#b45309] dark:text-[#ffc712]">
                        Main Campus · Ashanti Region
                      </p>
                      <h3 className="mt-1.5 text-xl font-bold text-[#8c003b] dark:text-stone-50">
                        Kumasi Campus Clinic (Tanoso)
                      </h3>
                      <p className="mt-2.5 text-sm text-[#191919]/75 dark:text-stone-300 leading-relaxed">
                        Located at Tanoso, Kumasi, delivering daily outpatient consultations, first-aid
                        triage, student medical examinations, and on-site pharmacy dispensing.
                      </p>
                    </div>
                    <dl className="pt-4 border-t border-[#191919]/10 dark:border-stone-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <dt className="text-[#191919]/55 dark:text-stone-400">Postal Address</dt>
                        <dd className="mt-0.5 font-mono text-[#191919] dark:text-stone-100 font-medium">
                          P.O. Box 1277, Kumasi, Ghana
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#191919]/55 dark:text-stone-400">Clinic Telephone</dt>
                        <dd className="mt-0.5 font-mono tabular-nums text-[#8c003b] dark:text-[#ffc712] font-semibold">
                          +233 50 161 3076
                        </dd>
                      </div>
                    </dl>
                  </div>
                </Tilt3DCard>
              </StaggerItem>

              <StaggerItem className="flex">
                <Tilt3DCard className="w-full flex" maxTiltDeg={4}>
                  <div className="w-full bg-white dark:bg-stone-900 rounded-xl border border-[#191919]/10 dark:border-stone-800 p-6 sm:p-7 flex flex-col justify-between gap-5 transition-all duration-200 hover:border-[#8c003b]/30 dark:hover:border-[#ffc712]/40 hover:shadow-[0_12px_28px_-16px_rgba(140,0,59,0.2)]">
                    <div>
                      <p className="text-xs font-semibold text-[#b45309] dark:text-[#ffc712]">
                        College of Agriculture Education · Mampong-Ashanti
                      </p>
                      <h3 className="mt-1.5 text-xl font-bold text-[#8c003b] dark:text-stone-50">
                        Asante-Mampong Campus Clinic
                      </h3>
                      <p className="mt-2.5 text-sm text-[#191919]/75 dark:text-stone-300 leading-relaxed">
                        A 15-bed campus health facility providing outpatient consultations, observation
                        care, laboratory referrals, and pharmacy services for students and staff.
                      </p>
                    </div>
                    <dl className="pt-4 border-t border-[#191919]/10 dark:border-stone-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <dt className="text-[#191919]/55 dark:text-stone-400">Postal Address</dt>
                        <dd className="mt-0.5 font-mono text-[#191919] dark:text-stone-100 font-medium">
                          P.O. Box 40, Mampong-Ashanti
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#191919]/55 dark:text-stone-400">Clinic Telephone</dt>
                        <dd className="mt-0.5 font-mono tabular-nums text-[#8c003b] dark:text-[#ffc712] font-semibold">
                          +233 20 161 3082
                        </dd>
                      </div>
                    </dl>
                  </div>
                </Tilt3DCard>
              </StaggerItem>
            </StaggerGroup>
          </div>
        </section>

        {/* Interactive Animated Patient Visit Guide */}
        <section id="visit-guide" className="scroll-mt-16 border-b border-[#191919]/10 dark:border-stone-800 bg-white dark:bg-[#141212]">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
            <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
                  Patient Journey
                </p>
                <h2 className="font-display mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#191919] dark:text-stone-50">
                  How your campus clinic visit works
                </h2>
              </div>
              <p className="text-xs text-[#191919]/60 dark:text-stone-400">
                Select any stage below to preview your campus care workflow.
              </p>
            </Reveal>

            <div
              onMouseEnter={() => setJourneyPaused(true)}
              onMouseLeave={() => setJourneyPaused(false)}
              className="mt-10"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {VISIT_STEPS.map((item, idx) => {
                  const isActive = idx === activeJourneyStep;
                  return (
                    <button
                      key={item.step}
                      type="button"
                      onClick={() => setActiveJourneyStep(idx)}
                      className={`group relative text-left rounded-xl border p-6 flex flex-col justify-between transition-all duration-250 cursor-pointer ${
                        isActive
                          ? 'bg-[#8c003b] text-white border-[#8c003b] shadow-[0_14px_30px_-16px_rgba(140,0,59,0.55)] -translate-y-0.5'
                          : 'bg-white dark:bg-stone-900 text-[#191919] dark:text-stone-100 border-[#191919]/10 dark:border-stone-800 hover:border-[#8c003b]/35 dark:hover:border-[#ffc712]/45 hover:-translate-y-0.5'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-mono text-2xl font-bold tabular-nums transition-colors duration-200 ${
                              isActive
                                ? 'text-[#ffc712]'
                                : 'text-[#8c003b]/30 dark:text-[#ffc712]/45 group-hover:text-[#8c003b] dark:group-hover:text-[#ffc712]'
                            }`}
                          >
                            {item.step}
                          </span>
                          <span
                            className={`text-[11px] font-mono tabular-nums ${
                              isActive ? 'text-white/75' : 'text-[#191919]/40 dark:text-stone-500'
                            }`}
                          >
                            Step {idx + 1} / 4
                          </span>
                        </div>
                        <h3
                          className={`mt-3 text-base font-bold ${
                            isActive ? 'text-white' : 'text-[#191919] dark:text-stone-100'
                          }`}
                        >
                          {item.title}
                        </h3>
                        <p
                          className={`mt-2 text-sm leading-relaxed ${
                            isActive ? 'text-white/85' : 'text-[#191919]/70 dark:text-stone-300'
                          }`}
                        >
                          {item.body}
                        </p>
                      </div>

                      <div className="mt-5 pt-3 border-t border-current/15">
                        <div className="h-1 w-full rounded-full bg-current/15 overflow-hidden">
                          {isActive && (
                            <motion.div
                              key={`journey-bar-${item.step}-${journeyPaused ? 'hold' : 'run'}`}
                              initial={{ scaleX: journeyPaused || prefersReducedMotion ? 1 : 0 }}
                              animate={{ scaleX: 1 }}
                              transition={
                                journeyPaused || prefersReducedMotion
                                  ? { duration: 0.2 }
                                  : { duration: 4.2, ease: 'linear' }
                              }
                              style={{ transformOrigin: 'left center' }}
                              className="h-full w-full bg-[#ffc712]"
                            />
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Animated Active Stage Summary Strip */}
              <div className="mt-5 rounded-xl border border-[#191919]/10 dark:border-stone-800 bg-[#f7f6f4] dark:bg-stone-900 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={VISIT_STEPS[activeJourneyStep].step}
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    transition={{ duration: 0.22, ease: CLINICAL_EASE }}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
                  >
                    <span className="font-mono font-bold text-[#8c003b] dark:text-[#ffc712] tabular-nums">
                      {VISIT_STEPS[activeJourneyStep].step}. {VISIT_STEPS[activeJourneyStep].title}
                    </span>
                    <span className="text-[#191919]/35 dark:text-stone-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#191919]/75 dark:text-stone-300">
                      {VISIT_STEPS[activeJourneyStep].highlight}
                    </span>
                  </motion.div>
                </AnimatePresence>

                <Link
                  to={portalTarget}
                  className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline whitespace-nowrap shrink-0"
                >
                  {isAuthenticated ? 'Open Portal →' : 'Start Now →'}
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Clean Portal Access Callout */}
        <section className="bg-white dark:bg-[#141212]">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
            <Reveal>
              <div className="rounded-xl bg-gradient-to-r from-[#8c003b] to-[#69002c] text-white p-7 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-[0_16px_38px_-20px_rgba(115,0,48,0.55)]">
                <div className="min-w-0 max-w-2xl">
                  <p className="text-xs font-semibold text-[#ffc712]">USTED Health Portal</p>
                  <h2 className="font-display mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    Ready to schedule or manage your clinic visit?
                  </h2>
                  <p className="mt-2 text-sm text-white/80 leading-relaxed">
                    Students, university staff, clinicians, reception officers, and pharmacists sign
                    in through one unified campus health portal.
                  </p>
                </div>
                <div className="w-full md:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                  <Link
                    to={portalTarget}
                    className="px-6 py-3 text-sm font-semibold text-center text-[#191919] bg-[#dd9933] hover:bg-[#ffc712] active:scale-[0.98] rounded-md transition-all duration-150 whitespace-nowrap"
                  >
                    {isAuthenticated ? 'Open Portal' : 'Sign In'}
                  </Link>
                  <Link
                    to="/register"
                    className="px-6 py-3 text-sm font-semibold text-center text-white border border-white/35 hover:bg-white/10 active:scale-[0.98] rounded-md transition-all duration-150 whitespace-nowrap"
                  >
                    Patient Registration
                  </Link>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      {/* Official USTED Maroon Footer */}
      <footer className="bg-[#730030] text-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs">
          <div className="flex items-start gap-3.5 min-w-0">
            <BrandMark variant="light" className="w-10 h-10 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">
                University of Skills Training and Entrepreneurial Development (USTED)
              </p>
              <p className="mt-1 text-[#ffc712] leading-relaxed">
                “Nimdeɛ ne nsaanonwuma suakyerɛ ma mpontuo” · Kumasi &amp; Asante-Mampong Campuses
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
            <a
              href="https://usted.edu.gh/"
              target="_blank"
              rel="noreferrer"
              className="text-white/90 hover:text-[#ffc712] transition-colors whitespace-nowrap"
            >
              usted.edu.gh
            </a>
            <Link
              to="/login"
              className="text-white/90 hover:text-[#ffc712] transition-colors whitespace-nowrap"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="text-white/90 hover:text-[#ffc712] transition-colors whitespace-nowrap"
            >
              Patient Registration
            </Link>
            <ThemeToggle variant="dark-bar" />
          </div>
        </div>
        <div className="bg-[#5c0026] border-t border-white/10">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col sm:flex-row justify-between gap-2 text-[11px] text-white/75">
            <p>USTED Directorate of University Health Services · P.O. Box 1277, Kumasi, Ghana</p>
            <p className="font-mono tabular-nums">registrar@usted.edu.gh · +233 50 161 3076</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
