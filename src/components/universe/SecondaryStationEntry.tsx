import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight } from 'lucide-react';

/**
 * Secondary world entry ("สถานีอวกาศ") — 2.5D SVG + motion only.
 * No Three.js/WebGL and no external assets. The real home renders underneath,
 * so the flight adds zero extra load time. Tone stays calm and mature.
 */

const StationSVG: React.FC = () => (
  <svg viewBox="0 0 320 190" className="h-36 w-72 drop-shadow-[0_20px_34px_rgba(8,47,133,0.35)] sm:h-44 sm:w-96" aria-hidden="true">
    <ellipse cx="70" cy="92" rx="52" ry="18" fill="none" stroke="#38bdf8" strokeWidth="3" opacity="0.75" />
    <ellipse cx="250" cy="92" rx="52" ry="18" fill="none" stroke="#38bdf8" strokeWidth="3" opacity="0.75" />
    <rect x="128" y="74" width="64" height="40" rx="10" fill="#e2e8f0" stroke="#64748b" strokeWidth="2.5" />
    <circle cx="160" cy="94" r="13" fill="#0ea5e9" stroke="#0369a1" strokeWidth="2.5" />
    <path d="M160 81 L163 90 L172 90 L165 95 L167 104 L160 99 L153 104 L155 95 L148 90 L157 90 Z" fill="#ffffff" />
    <rect x="106" y="82" width="22" height="24" rx="6" fill="#cbd5e1" stroke="#64748b" strokeWidth="2" />
    <rect x="192" y="82" width="22" height="24" rx="6" fill="#cbd5e1" stroke="#64748b" strokeWidth="2" />
    <line x1="160" y1="74" x2="160" y2="52" stroke="#94a3b8" strokeWidth="4" strokeLinecap="round" />
    <circle cx="160" cy="44" r="10" fill="#fde047" stroke="#ca8a04" strokeWidth="2.5" />
    <path d="M136 116 L184 116 L176 132 L144 132 Z" fill="#334155" />
    <circle cx="52" cy="52" r="4" fill="#7dd3fc" />
    <circle cx="272" cy="66" r="4" fill="#a5b4fc" />
    <path d="M42 130 L58 104 L74 130 Z" fill="none" stroke="#67e8f9" strokeWidth="3" strokeLinejoin="round" />
    <path d="M244 138 L244 112 L268 138" fill="none" stroke="#67e8f9" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

const HoloChartSVG: React.FC<{ pct: number }> = ({ pct }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <svg viewBox="0 0 220 120" className="h-24 w-44 sm:h-28 sm:w-56" aria-hidden="true">
      <path d="M18 102 L202 102" stroke="#475569" strokeWidth="2" />
      <path d="M18 102 L18 16" stroke="#475569" strokeWidth="2" />
      <path d="M18 86 L66 66 L112 76 L158 42 L202 30" fill="none" stroke="#38bdf8" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="158" cy="42" r="6" fill="#38bdf8" stroke="#ffffff" strokeWidth="2" />
      <rect x="18" y="102" width="184" height="8" rx="4" fill="#1e293b" />
      <rect x="18" y="102" width={(184 * clamped) / 100} height="8" rx="4" fill="#22d3ee" />
      <text x="202" y="24" textAnchor="end" fontSize="16" fontWeight="800" fill="#e0f2fe">
        {clamped}%
      </text>
    </svg>
  );
};

interface SecondaryFlyInOverlayProps {
  visible: boolean;
  fullMode: boolean;
  studentName: string;
  onFinish: () => void;
}

export const SecondaryFlyInOverlay: React.FC<SecondaryFlyInOverlayProps> = ({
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
          aria-label="กำลังเดินทางเข้าสู่สถานีอวกาศ"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.42, ease: 'easeOut' } }}
          className="fixed inset-0 z-50 overflow-hidden bg-[radial-gradient(ellipse_at_50%_18%,#1e3a8a_0%,#0f172a_55%,#020617_100%)]"
        >
          <button
            type="button"
            onClick={onFinish}
            aria-label="ข้ามฉากเปิดตัว"
            className="absolute right-4 top-4 z-20 min-h-[48px] rounded-full border border-slate-600 bg-slate-900/85 px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-800 active:translate-y-0.5"
          >
            ข้าม ✕
          </button>
          {fullMode ? (
            <div className="flex h-full flex-col items-center justify-center px-4">
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0.35, scale: 0.92 }}
                animate={{ opacity: [0.35, 0.7, 0.5], scale: [0.92, 1.06, 1] }}
                transition={{ duration: 2.4, ease: 'easeInOut' }}
                className="absolute left-1/2 top-[16%] h-40 w-40 -translate-x-1/2 rounded-full bg-cyan-400/20 blur-3xl"
              />
              <motion.div
                initial={{ scale: 0.82, opacity: 0.45 }}
                animate={{ scale: 1.06, opacity: 1 }}
                transition={{ duration: 2.2, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 -mb-8"
              >
                <StationSVG />
              </motion.div>
              <motion.div
                initial={{ y: 18, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.45, duration: 0.6, ease: 'easeOut' }}
                className="relative z-10 rounded-full border border-slate-700 bg-slate-900/85 px-5 py-2.5 text-center shadow-lg backdrop-blur"
              >
                <p className="text-sm font-semibold text-slate-100 sm:text-base">
                  ยินดีต้อนรับสู่สถานีอวกาศ {studentName}
                </p>
              </motion.div>
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.8, 0.25] }}
                transition={{ duration: 2.2, ease: 'easeInOut' }}
                className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-cyan-300/60 to-transparent"
              />
            </div>
          ) : (
            <div className="flex h-full items-center justify-center px-4">
              <p className="rounded-2xl border border-slate-700 bg-slate-900/90 px-6 py-4 text-center text-base font-semibold text-slate-100 shadow-lg">
                ยินดีต้อนรับสู่สถานีอวกาศ {studentName}
              </p>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface SecondaryStationHeroProps {
  studentName: string;
  completedCount: number;
  lessonCount: number;
  avgScorePct: number;
  totalScore: number;
  onContinue: () => void;
}

export const SecondaryStationHero: React.FC<SecondaryStationHeroProps> = ({
  studentName,
  completedCount,
  lessonCount,
  avgScorePct,
  totalScore,
  onContinue,
}) => {
  const pct = lessonCount > 0 ? Math.round((completedCount / lessonCount) * 100) : 0;
  const allDone = lessonCount > 0 && completedCount >= lessonCount;

  return (
    <section
      aria-label="แผงสถานีอวกาศ"
      className="relative overflow-hidden rounded-3xl border border-slate-700 bg-[linear-gradient(140deg,#0f172a_0%,#1e3a8a_65%,#155e75_120%)] p-5 text-slate-100 shadow-[0_16px_36px_rgba(2,6,23,0.28)] sm:p-6"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-2">
          <p className="inline-flex items-center gap-2 rounded-full border border-slate-600 bg-slate-900/60 px-3 py-1 text-[11px] font-semibold text-cyan-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            สถานีอวกาศ · แผงความก้าวหน้า
          </p>
          <h2 className="truncate text-xl font-bold tracking-tight text-white sm:text-2xl">
            สวัสดี {studentName}
          </h2>
          <p className="text-xs text-slate-300 sm:text-sm">
            {allDone
              ? 'เรียนครบทุกบทในชุดนี้แล้ว'
              : 'บทเรียนถัดไปพร้อมให้เรียนต่อจากข้อมูลจริงของคุณ'}
          </p>
          <div className="flex flex-wrap gap-2 pt-1 text-xs">
            <span className="rounded-lg border border-slate-600 bg-slate-900/60 px-2.5 py-1.5 font-mono font-semibold">
              {completedCount}/{lessonCount} บท
            </span>
            <span className="rounded-lg border border-slate-600 bg-slate-900/60 px-2.5 py-1.5 font-mono font-semibold">
              เฉลี่ย {avgScorePct}%
            </span>
            <span className="rounded-lg border border-slate-600 bg-slate-900/60 px-2.5 py-1.5 font-mono font-semibold">
              {totalScore} คะแนน
            </span>
          </div>
          <button
            type="button"
            onClick={onContinue}
            className="mt-2 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-[0_8px_20px_rgba(34,211,238,0.25)] transition hover:bg-cyan-400"
          >
            เรียนต่อ
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="shrink-0 rounded-2xl border border-slate-700 bg-slate-900/70 p-3 backdrop-blur">
          <HoloChartSVG pct={pct} />
          <p className="mt-1 text-center text-[11px] font-medium text-slate-400">
            ความก้าวหน้าจากคะแนนจริง
          </p>
        </div>
      </div>
    </section>
  );
};
