import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ResilientImage } from './BrandMark';
import { CLINICAL_EASE } from './MotionPrimitives';

interface ReelScene {
  id: string;
  src: string;
  alt: string;
  fallbackTitle: string;
  kicker: string;
  caption: string;
  initialTransform: { scale: number; x: string; y: string };
  targetTransform: { scale: number; x: string; y: string };
}

const REEL_SCENES: ReelScene[] = [
  {
    id: 'reception',
    src: '/src/assets/images/usted_clinic_hero_1796676588240.jpg',
    alt: 'USTED Campus Health Services reception atrium in Kumasi, Ghana',
    fallbackTitle: 'USTED Campus Health Services',
    kicker: 'Directorate of University Health Services',
    caption: 'Fast digital check-in across Kumasi (Tanoso) & Asante-Mampong clinics',
    initialTransform: { scale: 1.02, x: '0%', y: '0%' },
    targetTransform: { scale: 1.1, x: '-1.8%', y: '-1%' },
  },
  {
    id: 'clinical',
    src: '/src/assets/images/usted_clinical_care_1796676590277.jpg',
    alt: 'USTED medical doctor consulting with a student patient',
    fallbackTitle: 'Outpatient Clinical Consultations',
    kicker: 'Outpatient Clinical Care',
    caption: 'Attentive consultations backed by complete digital medical histories',
    initialTransform: { scale: 1.09, x: '1.5%', y: '0%' },
    targetTransform: { scale: 1.02, x: '-1%', y: '-1%' },
  },
  {
    id: 'pharmacy',
    src: '/src/assets/images/usted_campus_pharmacy_1796676590875.jpg',
    alt: 'USTED campus pharmacist verifying an electronic prescription',
    fallbackTitle: 'USTED Campus Pharmacy Dispensary',
    kicker: 'USTED Campus Dispensary',
    caption: 'Direct electronic prescriptions with instant SMS pickup alerts',
    initialTransform: { scale: 1.03, x: '-1.2%', y: '0.8%' },
    targetTransform: { scale: 1.1, x: '1.4%', y: '-0.8%' },
  },
];

const SCENE_DURATION_MS = 6000;

export function HeroCinematicReel() {
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(
    typeof document === 'undefined' ? true : !document.hidden
  );

  const effectivePlaying = isPlaying && !prefersReducedMotion && inView && tabVisible;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => setInView(entries[0]?.isIntersecting ?? true),
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onVisibility = () => setTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!effectivePlaying) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % REEL_SCENES.length);
    }, SCENE_DURATION_MS);
    return () => window.clearInterval(timer);
  }, [effectivePlaying, activeIndex]);

  // Quietly warm the next scene image in browser cache so crossfades never stall
  useEffect(() => {
    const nextScene = REEL_SCENES[(activeIndex + 1) % REEL_SCENES.length];
    const img = new Image();
    img.decoding = 'async';
    img.src = nextScene.src;
  }, [activeIndex]);

  const currentScene = REEL_SCENES[activeIndex];

  return (
    <motion.div
      ref={containerRef}
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.45, delay: 0.05, ease: CLINICAL_EASE }}
      className="lg:col-span-6 relative rounded-xl overflow-hidden border border-[#191919]/10 min-h-[360px] sm:min-h-[440px] lg:min-h-0 flex flex-col justify-between shadow-[0_12px_36px_-18px_rgba(25,25,25,0.28)] bg-[#3d0019]"
    >
      {/* Crossfading Ken Burns Video-Style Scenes */}
      <div className="absolute inset-0 overflow-hidden">
        <AnimatePresence mode="sync" initial={false}>
          <motion.div
            key={currentScene.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.05, ease: 'easeInOut' }}
            className="absolute inset-0"
          >
            <motion.div
              key={`${currentScene.id}-${effectivePlaying ? 'play' : 'pause'}`}
              initial={
                prefersReducedMotion
                  ? { scale: 1, x: '0%', y: '0%' }
                  : currentScene.initialTransform
              }
              animate={
                effectivePlaying
                  ? currentScene.targetTransform
                  : { scale: 1.02, x: '0%', y: '0%' }
              }
              transition={
                effectivePlaying
                  ? { duration: SCENE_DURATION_MS / 1000 + 1.1, ease: 'linear' }
                  : { duration: 0.4, ease: CLINICAL_EASE }
              }
              className="w-full h-full will-change-transform"
            >
              <ResilientImage
                src={currentScene.src}
                alt={currentScene.alt}
                fallbackTitle={currentScene.fallbackTitle}
                loading="eager"
                fetchPriority={activeIndex === 0 ? 'high' : 'auto'}
                className="w-full h-full object-cover"
              />
            </motion.div>
          </motion.div>
        </AnimatePresence>

        {/* Measured Top & Bottom Contrast Scrims */}
        <div
          className="absolute inset-0 bg-gradient-to-b from-[#2b0012]/55 via-transparent to-[#3d0019]/95 pointer-events-none"
          aria-hidden="true"
        />
      </div>

      {/* Top Reel Story Timeline & Play/Pause Control */}
      <div className="relative z-10 p-4 sm:p-5 flex items-center gap-3">
        <div
          className="flex-1 grid grid-cols-3 gap-2"
          role="tablist"
          aria-label="Campus clinic showcase scenes"
        >
          {REEL_SCENES.map((scene, idx) => {
            const isPast = idx < activeIndex;
            const isCurrent = idx === activeIndex;
            return (
              <button
                key={scene.id}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                aria-label={`View scene ${idx + 1}: ${scene.kicker}`}
                onClick={() => setActiveIndex(idx)}
                className="group py-2 focus-visible:outline-white cursor-pointer"
              >
                <span className="block h-1 w-full rounded-full bg-white/30 overflow-hidden">
                  {isPast ? (
                    <span className="block h-full w-full bg-[#ffc712]" />
                  ) : isCurrent ? (
                    <motion.span
                      key={`${scene.id}-${effectivePlaying ? 'run' : 'hold'}`}
                      initial={{ scaleX: effectivePlaying ? 0 : 1 }}
                      animate={{ scaleX: 1 }}
                      transition={
                        effectivePlaying
                          ? { duration: SCENE_DURATION_MS / 1000, ease: 'linear' }
                          : { duration: 0.2 }
                      }
                      style={{ transformOrigin: 'left center' }}
                      className="block h-full w-full bg-[#ffc712]"
                    />
                  ) : (
                    <span className="block h-full w-0 bg-[#ffc712]" />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setIsPlaying((prev) => !prev)}
          aria-label={effectivePlaying ? 'Pause campus showcase reel' : 'Play campus showcase reel'}
          className="w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 border border-white/25 text-white flex items-center justify-center backdrop-blur-sm active:scale-95 transition-all shrink-0"
        >
          {effectivePlaying ? (
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Play className="w-3.5 h-3.5 translate-x-[0.5px]" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Bottom Dynamic Scene Caption & Official Clinic Hours */}
      <div className="relative z-10 p-5 sm:p-7 text-white">
        <div className="min-h-[44px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentScene.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.32, ease: CLINICAL_EASE }}
            >
              <p className="text-xs font-semibold text-[#ffc712]">{currentScene.kicker}</p>
              <p className="mt-1 text-sm sm:text-[15px] font-medium text-white leading-snug">
                {currentScene.caption}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>

        <dl className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-3.5 border-t border-white/20 text-xs">
          <div>
            <dt className="text-white/75">Outpatient Clinic</dt>
            <dd className="mt-0.5 font-mono tabular-nums text-white font-semibold">
              Mon–Fri · 08:00–17:00
            </dd>
          </div>
          <div>
            <dt className="text-white/75">Campus Dispensary</dt>
            <dd className="mt-0.5 font-mono tabular-nums text-white font-semibold">
              Mon–Fri · 08:30–16:30
            </dd>
          </div>
          <div>
            <dt className="text-white/75">Saturday Urgent Care</dt>
            <dd className="mt-0.5 font-mono tabular-nums text-[#ffc712] font-semibold">
              Sat · 09:00–13:00
            </dd>
          </div>
        </dl>
      </div>
    </motion.div>
  );
}
