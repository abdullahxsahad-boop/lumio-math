import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Compass, Play } from 'lucide-react';

/**
 * Primary world entry ("ดินแดนผจญภัย") — 2.5D SVG + motion only.
 * No Three.js/WebGL and no external assets. The real home renders underneath,
 * so the fly-in adds zero extra load time.
 */

const AdventureShipSVG: React.FC = () => (
  <svg viewBox="0 0 200 150" className="h-28 w-40 sm:h-36 sm:w-52 drop-shadow-[0_18px_24px_rgba(2,132,199,0.25)]" aria-hidden="true">
    <path d="M100 14 L100 92 L146 92 Z" fill="#fde68a" stroke="#d97706" strokeWidth="3" />
    <path d="M96 30 L96 92 L58 92 Z" fill="#7dd3fc" stroke="#0284c7" strokeWidth="3" />
    <path d="M100 14 L126 34 L100 40 Z" fill="#f472b6" stroke="#db2777" strokeWidth="2.5" />
    <path d="M38 98 L162 98 L146 124 L54 124 Z" fill="#fb923c" stroke="#c2410c" strokeWidth="3" />
    <rect x="72" y="104" width="18" height="12" rx="3" fill="#fff7ed" />
    <rect x="96" y="104" width="18" height="12" rx="3" fill="#fff7ed" />
    <rect x="120" y="104" width="18" height="12" rx="3" fill="#fff7ed" />
    <circle cx="168" cy="78" r="13" fill="#fef9c3" stroke="#ca8a04" strokeWidth="2.5" />
    <text x="168" y="83" textAnchor="middle" fontSize="14" fontWeight="800" fill="#ca8a04">★</text>
  </svg>
);

const CastleIslandSVG: React.FC = () => (
  <svg viewBox="0 0 360 190" className="w-full max-w-md sm:max-w-lg" aria-hidden="true">
    <rect x="138" y="58" width="84" height="74" rx="10" fill="#e0f2fe" stroke="#0284c7" strokeWidth="3" />
    <path d="M132 60 L180 26 L228 60 Z" fill="#38bdf8" stroke="#0369a1" strokeWidth="3" />
    <rect x="168" y="64" width="24" height="22" rx="4" fill="#fff7ed" stroke="#0369a1" strokeWidth="2.5" />
    <rect x="172" y="102" width="16" height="30" rx="7" fill="#0369a1" />
    <rect x="96" y="82" width="30" height="50" rx="8" fill="#bae6fd" stroke="#0284c7" strokeWidth="3" />
    <rect x="234" y="82" width="30" height="50" rx="8" fill="#bae6fd" stroke="#0284c7" strokeWidth="3" />
    <path d="M92 84 L111 66 L130 84 Z" fill="#f472b6" stroke="#db2777" strokeWidth="2.5" />
    <path d="M230 84 L249 66 L268 84 Z" fill="#f472b6" stroke="#db2777" strokeWidth="2.5" />
    <line x1="180" y1="10" x2="180" y2="30" stroke="#92400e" strokeWidth="4" strokeLinecap="round" />
    <path d="M180 10 L206 18 L180 26 Z" fill="#fde047" stroke="#ca8a04" strokeWidth="2" />
    <ellipse cx="180" cy="142" rx="150" ry="34" fill="#d97706" stroke="#92400e" strokeWidth="3" />
    <ellipse cx="180" cy="130" rx="156" ry="28" fill="#34d399" stroke="#059669" strokeWidth="3" />
    <path d="M52 128 Q92 106 132 128" fill="none" stroke="#f59e0b" strokeWidth="10" strokeLinecap="round" />
    <text x="92" y="122" textAnchor="middle" fontSize="16" fontWeight="800" fill="#fff7ed">1</text>
    <text x="92" y="122" textAnchor="middle" fontSize="16" fontWeight="800" fill="none">1</text>
    <path d="M228 128 Q268 106 308 128" fill="none" stroke="#0284c7" strokeWidth="10" strokeLinecap="round" />
    <text x="268" y="122" textAnchor="middle" fontSize="16" fontWeight="800" fill="#ffffff">2</text>
    <circle cx="72" cy="86" r="16" fill="#4ade80" stroke="#15803d" strokeWidth="2.5" />
    <circle cx="288" cy="86" r="16" fill="#4ade80" stroke="#15803d" strokeWidth="2.5" />
  </svg>
);

interface PrimaryFlyInOverlayProps {
  visible: boolean;
  fullMode: boolean;
  studentName: string;
  onFinish: () => void;
}

export const PrimaryFlyInOverlay: React.FC<PrimaryFlyInOverlayProps> = ({
  visible,
  fullMode,
  studentName,
  onFinish,
}) => {
  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(onFinish, fullMode ? 2800 : 380);
    return () => window.clearTimeout(timer);
  }, [visible, fullMode, onFinish]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-label="กำลังบินเข้าสู่ดินแดนผจญภัย"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.42, ease: 'easeOut' } }}
          className="fixed inset-0 z-50 overflow-hidden bg-[linear-gradient(180deg,#38bdf8_0%,#bae6fd_45%,#fef9c3_80%,#dcfce7_100%)]"
        >
          <button
            type="button"
            onClick={onFinish}
            aria-label="ข้ามฉากเปิดตัว"
            className="absolute right-4 top-4 z-20 min-h-[48px] rounded-full border-2 border-sky-200 bg-white/95 px-5 py-2.5 text-sm font-extrabold text-sky-900 shadow-[0_5px_0_rgba(3,105,161,0.18)] transition hover:bg-white active:translate-y-0.5"
          >
            ข้าม ✕
          </button>
          {fullMode ? (
            <div className="flex h-full flex-col items-center justify-center px-4">
              <motion.div
                aria-hidden="true"
                initial={{ x: -34, opacity: 0.9 }}
                animate={{ x: -260, opacity: 0 }}
                transition={{ duration: 2.2, ease: [0.22, 1, 0.36, 1] }}
                className="absolute left-[10%] top-[24%] h-16 w-44 rounded-full bg-white/90 shadow-md blur-[1px]"
              />
              <motion.div
                aria-hidden="true"
                initial={{ x: 30, opacity: 0.9 }}
                animate={{ x: 240, opacity: 0 }}
                transition={{ duration: 2.2, ease: [0.22, 1, 0.36, 1] }}
                className="absolute right-[8%] top-[34%] h-20 w-52 rounded-full bg-white/90 shadow-md blur-[1px]"
              />
              <motion.div
                initial={{ x: -70, y: -30, scale: 0.8, rotate: -7 }}
                animate={{ x: 10, y: 8, scale: 1.05, rotate: [-3, 2, 0] }}
                transition={{ duration: 2.3, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 -mb-14 sm:-mb-16"
              >
                <AdventureShipSVG />
              </motion.div>
              <motion.div
                initial={{ y: 90, scale: 0.85, opacity: 0.5 }}
                animate={{ y: 0, scale: 1.05, opacity: 1 }}
                transition={{ duration: 2.0, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-0"
              >
                <CastleIslandSVG />
              </motion.div>
              <motion.p
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4, duration: 0.55 }}
                className="mt-2 rounded-full border-2 border-sky-200 bg-white/90 px-5 py-2 text-center text-sm font-extrabold text-sky-950 shadow-md sm:text-base"
              >
                ยินดีต้อนรับสู่ดินแดนผจญภัย {studentName}!
              </motion.p>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center px-4">
              <p className="rounded-3xl border-2 border-sky-200 bg-white/95 px-6 py-4 text-center text-base font-extrabold text-sky-950 shadow-lg sm:text-lg">
                ยินดีต้อนรับสู่ดินแดนผจญภัย {studentName}!
              </p>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface PrimaryAdventureHeroProps {
  studentName: string;
  completedCount: number;
  lessonCount: number;
  currentIndex: number | null;
  onContinue: () => void;
}

export const PrimaryAdventureHero: React.FC<PrimaryAdventureHeroProps> = ({
  studentName,
  completedCount,
  lessonCount,
  currentIndex,
  onContinue,
}) => {
  const allDone = lessonCount > 0 && completedCount >= lessonCount;
  const markers = Array.from({ length: Math.min(Math.max(lessonCount, 0), 12) }, (_, i) => i);
  const activeMarker = currentIndex !== null && allDone ? null : currentIndex;

  return (
    <section
      aria-label="แผนที่ดินแดนผจญภัย"
      className="relative overflow-hidden rounded-[28px] border-2 border-sky-200 bg-[linear-gradient(150deg,#e0f2fe_0%,#fef9c3_55%,#dcfce7_100%)] p-4 shadow-[0_10px_0_rgba(14,165,233,0.14),0_18px_34px_rgba(2,132,199,0.12)] sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-white/85 px-3 py-1 text-xs font-extrabold text-sky-900">
            <Compass className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
            ดินแดนผจญภัย
          </p>
          <h2 className="text-lg font-extrabold text-slate-900 sm:text-xl">
            เดินทางต่อเลย {studentName}!
          </h2>
          <p className="text-xs font-semibold text-slate-600 sm:text-sm">
            {allDone
              ? 'สำรวจครบทุกด่านแล้ว เก่งมาก!'
              : 'ด่านที่เรืองแสงคือจุดหมายต่อไปของหนู'}
          </p>
        </div>
        <button
          type="button"
          onClick={onContinue}
          className="lumio-clay-btn inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border-2 border-sky-200 bg-[linear-gradient(180deg,#38bdf8,#0284c7)] px-5 py-3 text-base font-extrabold text-white shadow-[0_5px_0_#0369a1,0_10px_20px_rgba(2,132,199,0.28)]"
        >
          <Play className="h-5 w-5 fill-current" aria-hidden="true" />
          ผจญภัยต่อ
        </button>
      </div>

      <div className="mt-4" aria-hidden="true">
        <svg viewBox="0 0 640 110" className="w-full" role="presentation">
          <path d="M28 72 Q150 28 280 62 T612 56" fill="none" stroke="#fbbf24" strokeWidth="10" strokeLinecap="round" opacity="0.85" />
          <path d="M28 72 Q150 28 280 62 T612 56" fill="none" stroke="#fef3c7" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 14" />
          {markers.length === 0 && (
            <text x="320" y="58" textAnchor="middle" fontSize="15" fontWeight="700" fill="#0369a1">
              ยังไม่มีด่านในแผนที่นี้
            </text>
          )}
          {markers.map((i) => {
            const x = markers.length === 1 ? 320 : 28 + (i * 584) / Math.max(markers.length - 1, 1);
            const y = 66 - Math.sin((i / Math.max(markers.length - 1, 1)) * Math.PI * 1.1) * 22;
            const done = i < completedCount;
            const active = i === activeMarker;
            return (
              <g key={i}>
                {active && <circle cx={x} cy={y} r="20" fill="#fde047" opacity="0.45" />}
                {active && <circle cx={x} cy={y} r="14" fill="none" stroke="#f59e0b" strokeWidth="3" strokeDasharray="4 4" />}
                <circle cx={x} cy={y} r={active ? 13 : 11} fill={done ? '#22c55e' : active ? '#0284c7' : '#ffffff'} stroke={done ? '#15803d' : '#0369a1'} strokeWidth="2.5" />
                <text x={x} y={y + 5} textAnchor="middle" fontSize="12" fontWeight="800" fill={done || active ? '#ffffff' : '#0369a1'}>
                  {done ? '✓' : i + 1}
                </text>
              </g>
            );
          })}
          <path d="M596 22 L612 34 L596 46 Z" fill="#f472b6" stroke="#db2777" strokeWidth="2" />
          <line x1="596" y1="18" x2="596" y2="50" stroke="#92400e" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
      <p className="mt-1 text-center text-[11px] font-semibold text-sky-900/70">
        {lessonCount > 0
          ? `ผ่านแล้ว ${completedCount}/${lessonCount} ด่าน`
          : 'รอคุณครูเปิดด่านแรกให้ก่อนนะ'}
      </p>
    </section>
  );
};
