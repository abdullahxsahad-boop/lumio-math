import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  playHappyChime,
  speakThaiGreeting,
  stopThaiSpeech,
} from './worldEntryHelpers';

/**
 * 100% original procedural cartoon mascot ("ลูมี่น้อย") waving hello.
 * Zero copyrighted characters or external images.
 */
const LumiMascotSVG: React.FC<{ waving: boolean }> = ({ waving }) => (
  <svg
    viewBox="0 0 180 180"
    className="w-28 h-28 sm:w-36 sm:h-36 drop-shadow-[0_10px_18px_rgba(14,116,180,0.22)] shrink-0"
    role="img"
    aria-label="ลูมี่น้อยโบกมือต้อนรับ"
  >
    {/* Ears */}
    <ellipse cx="62" cy="48" rx="16" ry="30" transform="rotate(-18 62 48)" fill="#fb923c" stroke="#c2410c" strokeWidth="3" />
    <ellipse cx="62" cy="49" rx="8" ry="18" transform="rotate(-18 62 49)" fill="#fed7aa" />
    <ellipse cx="118" cy="48" rx="16" ry="30" transform="rotate(18 118 48)" fill="#fb923c" stroke="#c2410c" strokeWidth="3" />
    <ellipse cx="118" cy="49" rx="8" ry="18" transform="rotate(18 118 49)" fill="#fed7aa" />

    {/* Body */}
    <ellipse cx="90" cy="134" rx="34" ry="28" fill="#fb923c" stroke="#c2410c" strokeWidth="3" />
    <ellipse cx="90" cy="138" rx="21" ry="18" fill="#fff7ed" />
    {/* Little LUMIO star badge on tummy */}
    <circle cx="90" cy="136" r="9" fill="#38bdf8" stroke="#0284c7" strokeWidth="2" />
    <text x="90" y="140" textAnchor="middle" fontSize="11" fontWeight="800" fill="white">★</text>

    {/* Waving Left Paw */}
    <motion.g
      style={{ originX: '58px', originY: '124px' }}
      animate={waving ? { rotate: [-14, 24, -14] } : { rotate: 0 }}
      transition={waving ? { duration: 1.05, repeat: Infinity, ease: 'easeInOut' } : undefined}
    >
      <ellipse cx="44" cy="112" rx="13" ry="10" transform="rotate(-32 44 112)" fill="#fb923c" stroke="#c2410c" strokeWidth="3" />
      <circle cx="38" cy="108" r="5" fill="#fed7aa" />
    </motion.g>

    {/* Right Paw */}
    <ellipse cx="128" cy="128" rx="12" ry="9" transform="rotate(24 128 128)" fill="#fb923c" stroke="#c2410c" strokeWidth="3" />

    {/* Head */}
    <circle cx="90" cy="84" r="40" fill="#fb923c" stroke="#c2410c" strokeWidth="3" />
    <ellipse cx="90" cy="94" rx="26" ry="20" fill="#fff7ed" />

    {/* LUMIO Beacon Star Headband */}
    <path d="M56 66 Q90 46 124 66" fill="none" stroke="#0ea5e9" strokeWidth="6" strokeLinecap="round" />
    <circle cx="90" cy="54" r="8" fill="#fde047" stroke="#ca8a04" strokeWidth="2" />

    {/* Eyes & Rosy Cheeks */}
    <circle cx="76" cy="84" r="5.5" fill="#1e293b" />
    <circle cx="74.5" cy="82" r="2" fill="#ffffff" />
    <circle cx="104" cy="84" r="5.5" fill="#1e293b" />
    <circle cx="102.5" cy="82" r="2" fill="#ffffff" />
    <ellipse cx="66" cy="95" rx="7" ry="4.5" fill="#fda4af" opacity="0.7" />
    <ellipse cx="114" cy="95" rx="7" ry="4.5" fill="#fda4af" opacity="0.7" />

    {/* Nose & Smile */}
    <ellipse cx="90" cy="92" rx="4.5" ry="3.2" fill="#7c2d12" />
    <path d="M81 100 Q90 109 99 100" fill="none" stroke="#7c2d12" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

/** Original procedural Hot-Air Balloon SVG for the Sky Garden fly-in scene. */
const HotAirBalloonSVG: React.FC = () => (
  <svg viewBox="0 0 180 230" className="w-44 h-56 sm:w-60 sm:h-76 drop-shadow-[0_22px_32px_rgba(14,116,180,0.28)]" aria-hidden="true">
    {/* Ropes */}
    <line x1="72" y1="142" x2="78" y2="178" stroke="#92400e" strokeWidth="2.5" />
    <line x1="108" y1="142" x2="102" y2="178" stroke="#92400e" strokeWidth="2.5" />
    {/* Basket */}
    <rect x="68" y="176" width="44" height="28" rx="7" fill="#d97706" stroke="#78350f" strokeWidth="3" />
    <line x1="68" y1="186" x2="112" y2="186" stroke="#92400e" strokeWidth="2" />
    <line x1="68" y1="196" x2="112" y2="196" stroke="#92400e" strokeWidth="2" />
    {/* Balloon Dome */}
    <path
      d="M90 14 C140 14 162 56 150 96 C141 124 118 142 108 146 L72 146 C62 142 39 124 30 96 C18 56 40 14 90 14 Z"
      fill="#38bdf8"
      stroke="#0369a1"
      strokeWidth="3.5"
    />
    {/* Stripes */}
    <path d="M90 14 C118 14 128 60 116 146 L64 146 C52 60 62 14 90 14 Z" fill="#fde047" />
    <path d="M90 14 C104 14 109 62 101 146 L79 146 C71 62 76 14 90 14 Z" fill="#fb7185" />
    {/* LUMIO star beacon */}
    <circle cx="90" cy="78" r="18" fill="#ffffff" opacity="0.92" />
    <text x="90" y="85" textAnchor="middle" fontSize="22" fontWeight="900" fill="#f59e0b">★</text>
  </svg>
);

/** Floating cartoon island SVG rising beneath the balloon. */
const FloatingIslandSVG: React.FC = () => (
  <svg viewBox="0 0 360 180" className="w-80 sm:w-[28rem]" aria-hidden="true">
    {/* Rainbow arc */}
    <path d="M70 100 A110 78 0 0 1 290 100" fill="none" stroke="#f472b6" strokeWidth="7" opacity="0.55" />
    <path d="M80 100 A100 70 0 0 1 280 100" fill="none" stroke="#fde047" strokeWidth="7" opacity="0.6" />
    <path d="M90 100 A90 62 0 0 1 270 100" fill="none" stroke="#38bdf8" strokeWidth="7" opacity="0.55" />
    {/* Trees */}
    <rect x="108" y="64" width="10" height="32" rx="4" fill="#92400e" />
    <circle cx="113" cy="54" r="22" fill="#22c55e" stroke="#15803d" strokeWidth="2.5" />
    <rect x="242" y="68" width="9" height="28" rx="4" fill="#92400e" />
    <circle cx="246" cy="58" r="18" fill="#4ade80" stroke="#15803d" strokeWidth="2.5" />
    {/* Little floating rocks under island */}
    <ellipse cx="180" cy="126" rx="112" ry="38" fill="#d97706" stroke="#92400e" strokeWidth="3" />
    <ellipse cx="180" cy="112" rx="124" ry="26" fill="#34d399" stroke="#059669" strokeWidth="3" />
    {/* Guiding Beacon flag */}
    <line x1="180" y1="42" x2="180" y2="96" stroke="#0369a1" strokeWidth="4" strokeLinecap="round" />
    <path d="M180 42 L212 52 L180 62 Z" fill="#fde047" stroke="#ca8a04" strokeWidth="2" />
  </svg>
);

interface KindergartenFlyInOverlayProps {
  visible: boolean;
  fullMode: boolean; // true = 2.6s balloon fly-in; false = calm 350ms fade
  studentName: string;
  onFinish: () => void;
}

/**
 * Full-screen world-entry fly-in overlay for Kindergarten ("สวนลอยฟ้า").
 * Real dashboard renders underneath immediately so ZERO extra load time is added.
 */
export const KindergartenFlyInOverlay: React.FC<KindergartenFlyInOverlayProps> = ({
  visible,
  fullMode,
  studentName,
  onFinish,
}) => {
  useEffect(() => {
    if (!visible) return;
    const durationMs = fullMode ? 2600 : 380;
    const timer = window.setTimeout(onFinish, durationMs);
    return () => window.clearTimeout(timer);
  }, [visible, fullMode, onFinish]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-modal="false"
          aria-label="กำลังบินเข้าสู่สวนลอยฟ้า"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.42, ease: 'easeOut' } }}
          className="fixed inset-0 z-50 overflow-hidden flex flex-col items-center justify-center bg-[linear-gradient(180deg,#38bdf8_0%,#bae6fd_46%,#fef9c3_86%,#dcfce7_100%)]"
        >
          {/* Prominent Skip button */}
          <button
            type="button"
            onClick={onFinish}
            aria-label="ข้ามฉากเปิดตัว"
            className="absolute top-4 right-4 z-20 min-h-[48px] px-5 py-2.5 rounded-full bg-white/95 hover:bg-white text-sky-900 font-extrabold text-sm border-2 border-sky-200 shadow-[0_5px_0_rgba(3,105,161,0.18)] active:translate-y-0.5 transition"
          >
            ข้าม ✕
          </button>

          {fullMode ? (
            <>
              {/* Sun & LUMIO Beacon Rays */}
              <motion.div
                aria-hidden="true"
                initial={{ scale: 0.85, opacity: 0.5 }}
                animate={{ scale: [0.85, 1.15, 1.05], opacity: [0.5, 0.9, 0.7] }}
                transition={{ duration: 2.5, ease: 'easeInOut' }}
                className="absolute top-10 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full blur-2xl bg-yellow-200/70"
              />

              {/* Parting fluffy clouds */}
              <motion.div
                aria-hidden="true"
                initial={{ x: -30, opacity: 0.95 }}
                animate={{ x: -240, opacity: 0 }}
                transition={{ duration: 2.1, ease: [0.22, 1, 0.36, 1] }}
                className="absolute top-[22%] left-[12%] w-48 h-20 rounded-full bg-white/95 blur-[1px] shadow-md"
              />
              <motion.div
                aria-hidden="true"
                initial={{ x: 30, opacity: 0.95 }}
                animate={{ x: 240, opacity: 0 }}
                transition={{ duration: 2.1, ease: [0.22, 1, 0.36, 1] }}
                className="absolute top-[30%] right-[10%] w-52 h-22 rounded-full bg-white/95 blur-[1px] shadow-md"
              />

              {/* Hot-air balloon gliding toward island */}
              <motion.div
                initial={{ y: -90, scale: 0.72, rotate: -6 }}
                animate={{ y: 26, scale: 1.04, rotate: [ -4, 4, 0 ] }}
                transition={{ duration: 2.2, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 -mb-20 sm:-mb-24"
              >
                <HotAirBalloonSVG />
              </motion.div>

              {/* Floating Sky Garden Island rising beneath */}
              <motion.div
                initial={{ y: 120, scale: 0.78, opacity: 0.4 }}
                animate={{ y: 0, scale: 1.08, opacity: 1 }}
                transition={{ duration: 2.0, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-0"
              >
                <FloatingIslandSVG />
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.35, duration: 0.6 }}
                className="mt-2 px-5 py-2.5 rounded-full bg-white/90 border-2 border-amber-200 shadow-md text-center sm:mt-3"
              >
                <p className="text-base sm:text-lg font-extrabold text-amber-950">
                  ยินดีต้อนรับสู่สวนลอยฟ้า น้อง{studentName}!
                </p>
              </motion.div>
            </>
          ) : (
            <div className="px-6 py-4 rounded-3xl bg-white/95 border-2 border-amber-200 shadow-lg text-center">
              <p className="text-lg font-extrabold text-amber-950">
                ยินดีต้อนรับสู่สวนลอยฟ้า น้อง{studentName}!
              </p>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface KindergartenMascotHeroProps {
  studentName: string;
  soundEnabled: boolean;
  reducedMotion: boolean;
  onToggleSound: () => void;
  onStartPlay: () => void;
}

const BOUNCING_NUMBERS = [
  { num: '1', bg: 'bg-[linear-gradient(145deg,#fde047,#f59e0b)]', ring: 'border-amber-300', text: 'text-amber-950', shadow: 'shadow-[0_6px_0_#b45309]' },
  { num: '2', bg: 'bg-[linear-gradient(145deg,#7dd3fc,#0284c7)]', ring: 'border-sky-200', text: 'text-white', shadow: 'shadow-[0_6px_0_#0369a1]' },
  { num: '3', bg: 'bg-[linear-gradient(145deg,#6ee7b7,#059669)]', ring: 'border-emerald-200', text: 'text-white', shadow: 'shadow-[0_6px_0_#047857]' },
  { num: '4', bg: 'bg-[linear-gradient(145deg,#fda4af,#e11d48)]', ring: 'border-rose-200', text: 'text-white', shadow: 'shadow-[0_6px_0_#9f1239]' },
  { num: '5', bg: 'bg-[linear-gradient(145deg,#c4b5fd,#7c3aed)]', ring: 'border-violet-200', text: 'text-white', shadow: 'shadow-[0_6px_0_#5b21b6]' },
];

/**
 * Interactive 2D/2.5D Sky Garden island hero shown on the Kindergarten Home ONLY.
 * Features waving mascot "ลูมี่น้อย", tappable bouncing numbers 1–5 with chimes,
 * muteable sound toggle, and big cheerful "เริ่มเล่น" button.
 */
export const KindergartenMascotHero: React.FC<KindergartenMascotHeroProps> = ({
  studentName,
  soundEnabled,
  reducedMotion,
  onToggleSound,
  onStartPlay,
}) => {
  const [poppedIndex, setPoppedIndex] = useState<number | null>(null);

  const handleTapNumber = (idx: number, num: string) => {
    setPoppedIndex(idx);
    if (soundEnabled) {
      playHappyChime(idx);
      speakThaiGreeting(num);
    }
    window.setTimeout(() => {
      setPoppedIndex((cur) => (cur === idx ? null : cur));
    }, 360);
  };

  const handleStartClick = () => {
    if (soundEnabled) {
      playHappyChime(4);
      speakThaiGreeting(`เก่งมากน้อง${studentName} มาเริ่มเล่นกันเลย!`);
    }
    onStartPlay();
  };

  return (
    <section
      aria-label="เกาะสวนลอยฟ้า"
      className="relative overflow-hidden rounded-[32px] border-2 border-sky-200 bg-[linear-gradient(165deg,#e0f2fe_0%,#fef9c3_58%,#dcfce7_100%)] p-5 sm:p-6 shadow-[0_10px_0_rgba(14,165,233,0.16),0_20px_38px_rgba(14,116,180,0.12)]"
    >
      {/* Top Sound Toggle */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/85 border border-sky-200 text-xs font-extrabold text-sky-900">
          <Sparkles className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
          เกาะสวนลอยฟ้า
        </span>
        <button
          type="button"
          onClick={() => {
            if (soundEnabled) stopThaiSpeech();
            else playHappyChime(2);
            onToggleSound();
          }}
          aria-pressed={soundEnabled}
          aria-label={soundEnabled ? 'ปิดเสียง' : 'เปิดเสียง'}
          className={`min-h-[42px] px-3.5 py-2 rounded-full border-2 text-xs font-extrabold inline-flex items-center gap-1.5 transition active:scale-95 ${
            soundEnabled
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-white/90 border-slate-300 text-slate-600'
          }`}
        >
          {soundEnabled ? (
            <>
              <Volume2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              <span>เปิดเสียง</span>
            </>
          ) : (
            <>
              <VolumeX className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <span>ปิดเสียง</span>
            </>
          )}
        </button>
      </div>

      {/* Island Content */}
      <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
        <motion.div
          animate={reducedMotion ? undefined : { y: [0, -6, 0] }}
          transition={reducedMotion ? undefined : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
          className="cursor-pointer"
          onClick={() => {
            if (soundEnabled) {
              playHappyChime(0);
              speakThaiGreeting(`สวัสดีจ้าน้อง${studentName}!`);
            }
          }}
        >
          <LumiMascotSVG waving={!reducedMotion} />
        </motion.div>

        <div className="flex-1 min-w-0 text-center sm:text-left space-y-3">
          <div className="space-y-1">
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              ลูมี่น้อยยินดีต้อนรับ!
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-slate-600">
              แตะตัวเลขให้เด้ง หรือกดปุ่มใหญ่ด้านล่างเลย
            </p>
          </div>

          {/* Tappable bouncing numbers 1–5 */}
          <div className="flex items-center justify-center sm:justify-start gap-2.5 flex-wrap">
            {BOUNCING_NUMBERS.map((item, idx) => (
              <motion.button
                key={item.num}
                type="button"
                aria-label={`เลข ${item.num}`}
                animate={
                  poppedIndex === idx
                    ? { scale: [1, 1.32, 0.92, 1.08, 1], y: [0, -14, 0] }
                    : { scale: 1, y: 0 }
                }
                transition={{ duration: 0.36, ease: 'easeOut' }}
                whileTap={reducedMotion ? undefined : { scale: 0.9 }}
                onClick={() => handleTapNumber(idx, item.num)}
                className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border-2 ${item.bg} ${item.ring} ${item.text} ${item.shadow} font-extrabold text-xl sm:text-2xl font-mono flex items-center justify-center active:translate-y-1 transition-transform`}
              >
                {item.num}
              </motion.button>
            ))}
          </div>

          {/* Big Play Button */}
          <div className="pt-1">
            <button
              type="button"
              onClick={handleStartClick}
              className="lumio-clay-btn w-full sm:w-auto min-h-[56px] px-8 py-3.5 rounded-3xl bg-[linear-gradient(180deg,#4ade80,#16a34a)] border-2 border-emerald-200 text-white text-lg font-extrabold shadow-[0_6px_0_#15803d,0_12px_22px_rgba(22,163,74,0.28)] inline-flex items-center justify-center gap-2.5"
            >
              <Play className="w-6 h-6 fill-current" aria-hidden="true" />
              <span>เริ่มเล่น</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
