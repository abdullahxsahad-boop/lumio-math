import React, { useRef } from 'react';
import { Crown, Medal, Trophy } from 'lucide-react';
import { StudentRecord } from '../../types';

/**
 * Lightweight pointer-driven 3D perspective tilt props for desktop cards.
 * Automatically disabled on touch pointers and prefers-reduced-motion.
 */
export function useCard3DTilt(maxDeg = 5) {
  const ref = useRef<HTMLButtonElement>(null);

  const canTilt = () => {
    if (typeof window === 'undefined') return false;
    const finePointer = window.matchMedia?.('(pointer: fine)').matches;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return Boolean(finePointer && !reduced);
  };

  const onMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!canTilt() || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const rotateY = (x - 0.5) * maxDeg * 2;
    const rotateX = (0.5 - y) * maxDeg * 2;
    ref.current.style.transform = `perspective(900px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateY(-4px)`;
  };

  const onMouseLeave = () => {
    if (!ref.current) return;
    ref.current.style.transform = '';
  };

  return { ref, onMouseMove, onMouseLeave };
}

/**
 * Kindergarten: Floating glossy 3D clay geometric toys (star, cube, sphere, pyramid).
 */
export const Kindergarten3DOrnaments: React.FC = () => (
  <div aria-hidden="true" className="pointer-events-none select-none relative h-24 w-36 sm:h-28 sm:w-44 shrink-0">
    {/* Soft grounded shadow */}
    <div className="absolute bottom-0.5 right-2 w-28 h-4 rounded-full bg-amber-900/15 blur-md" />

    {/* 3D Clay Rounded Cube */}
    <div className="lumio-float-slow absolute right-2 bottom-3 w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[linear-gradient(145deg,#fb7185_0%,#f43f5e_55%,#be123c_100%)] shadow-[0_10px_0_#9f1239,0_16px_26px_rgba(190,18,60,0.28),inset_0_3px_6px_rgba(255,255,255,0.5)] rotate-[-8deg] flex items-center justify-center">
      <span className="text-white font-extrabold text-xl sm:text-2xl font-mono drop-shadow-sm">1+2</span>
    </div>

    {/* 3D Glossy Sky Sphere */}
    <div className="lumio-float-delay absolute left-2 top-3 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[radial-gradient(circle_at_32%_28%,#bae6fd_0%,#38bdf8_42%,#0284c7_88%,#0369a1_100%)] shadow-[0_8px_18px_rgba(2,132,199,0.34),inset_0_-4px_8px_rgba(12,74,110,0.32)] flex items-center justify-center">
      <span className="text-white font-extrabold text-sm sm:text-base font-mono">★</span>
    </div>

    {/* 3D Emerald Mini Block */}
    <div className="lumio-float absolute left-10 bottom-1 w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[linear-gradient(145deg,#6ee7b7_0%,#10b981_58%,#047857_100%)] shadow-[0_5px_0_#065f46,0_10px_16px_rgba(4,120,87,0.26),inset_0_2px_4px_rgba(255,255,255,0.45)] rotate-[12deg] flex items-center justify-center">
      <span className="text-white font-extrabold text-sm font-mono">=</span>
    </div>

    {/* Glossy Highlight Dot */}
    <div className="absolute right-12 top-1 w-5 h-5 rounded-full bg-[radial-gradient(circle_at_30%_30%,#fef08a,#f59e0b_80%)] shadow-[0_4px_10px_rgba(217,119,6,0.35)] lumio-float-slow" />
  </div>
);

/**
 * Primary: Floating 2.5D faceted crystal math shapes for the adventure hero.
 */
export const Primary3DShapes: React.FC = () => (
  <div aria-hidden="true" className="pointer-events-none select-none relative hidden sm:block w-40 h-28 shrink-0">
    {/* Orbital glow */}
    <div className="absolute inset-0 rounded-full bg-sky-300/20 blur-2xl" />

    {/* 3D Rotating Mini Cube */}
    <div className="lumio-cube-stage-sm absolute right-4 top-3">
      <div className="lumio-cube-sm">
        <div className="lumio-cube-face-sm lumio-cf-front">∑</div>
        <div className="lumio-cube-face-sm lumio-cf-back">×</div>
        <div className="lumio-cube-face-sm lumio-cf-right">÷</div>
        <div className="lumio-cube-face-sm lumio-cf-left">+</div>
        <div className="lumio-cube-face-sm lumio-cf-top">π</div>
        <div className="lumio-cube-face-sm lumio-cf-bottom">★</div>
      </div>
    </div>

    {/* Glossy Gold Coin / Star Badge */}
    <div className="lumio-float-delay absolute left-3 bottom-2 w-12 h-12 rounded-2xl bg-[linear-gradient(145deg,#fde047_0%,#f59e0b_60%,#b45309_100%)] shadow-[0_6px_0_#92400e,0_12px_22px_rgba(180,83,9,0.38),inset_0_2px_4px_rgba(255,255,255,0.65)] rotate-[-10deg] flex items-center justify-center">
      <Trophy className="w-6 h-6 text-amber-950 drop-shadow-xs" />
    </div>

    {/* Translucent Glass Prism Tile */}
    <div className="lumio-float-slow absolute left-14 top-1 w-9 h-9 rounded-xl bg-white/20 backdrop-blur-md border border-white/40 shadow-[0_8px_18px_rgba(7,56,120,0.22)] rotate-[14deg] flex items-center justify-center text-white font-bold text-sm font-mono">
      %
    </div>
  </div>
);

/**
 * Secondary: Pure-CSS 3D rotating translucent glass cube with orbital ring & math symbols.
 */
export const Secondary3DCube: React.FC = () => (
  <div aria-hidden="true" className="pointer-events-none select-none relative hidden sm:flex items-center justify-center w-44 h-36 shrink-0">
    {/* Soft ambient light */}
    <div className="absolute w-32 h-32 rounded-full bg-cyan-400/20 blur-2xl" />

    {/* Tilted orbital ring */}
    <div className="lumio-orbit-ring absolute w-36 h-36 rounded-full border border-sky-300/35" />
    <div className="lumio-orbit-ring-alt absolute w-28 h-28 rounded-full border border-indigo-300/25" />

    {/* True 3D Cube */}
    <div className="lumio-cube-stage">
      <div className="lumio-cube">
        <div className="lumio-cube-face lumio-cf-front">∑</div>
        <div className="lumio-cube-face lumio-cf-back">∞</div>
        <div className="lumio-cube-face lumio-cf-right">π</div>
        <div className="lumio-cube-face lumio-cf-left">√x</div>
        <div className="lumio-cube-face lumio-cf-top">Δ</div>
        <div className="lumio-cube-face lumio-cf-bottom">f(x)</div>
      </div>
    </div>
  </div>
);

interface StudentPodium3DProps {
  topThree: StudentRecord[];
  currentStudentId: string;
  variant: 'primary' | 'secondary';
  formatName: (stu: StudentRecord) => string;
}

/**
 * Elevated 3D architectural podium for top 3 classmates.
 */
export const StudentPodium3D: React.FC<StudentPodium3DProps> = ({
  topThree,
  currentStudentId,
  variant,
  formatName,
}) => {
  if (topThree.length === 0) return null;

  // Arrange visually as [2nd, 1st, 3rd]
  const ordered: Array<{ rank: number; stu: StudentRecord; height: string }> = [];
  if (topThree[1]) ordered.push({ rank: 2, stu: topThree[1], height: 'h-24' });
  if (topThree[0]) ordered.push({ rank: 1, stu: topThree[0], height: 'h-32' });
  if (topThree[2]) ordered.push({ rank: 3, stu: topThree[2], height: 'h-20' });

  const isPrimary = variant === 'primary';

  return (
    <div className="pt-4 pb-2 px-1 sm:px-4">
      <div className="grid grid-cols-3 items-end gap-2 sm:gap-4 max-w-lg mx-auto">
        {ordered.map(({ rank, stu, height }) => {
          const isMe = stu.id === currentStudentId;
          const isFirst = rank === 1;
          const isSecond = rank === 2;

          const topCap = isFirst
            ? 'bg-[linear-gradient(180deg,#fef08a_0%,#facc15_100%)] border-amber-300 text-amber-950'
            : isSecond
              ? isPrimary
                ? 'bg-[linear-gradient(180deg,#f1f5f9_0%,#cbd5e1_100%)] border-slate-300 text-slate-900'
                : 'bg-[linear-gradient(180deg,#e2e8f0_0%,#94a3b8_100%)] border-slate-300 text-slate-950'
              : 'bg-[linear-gradient(180deg,#fed7aa_0%,#fb923c_100%)] border-orange-300 text-orange-950';

          const frontFace = isFirst
            ? 'bg-[linear-gradient(180deg,#f59e0b_0%,#b45309_100%)] text-white shadow-[0_14px_28px_rgba(180,83,9,0.28)]'
            : isSecond
              ? isPrimary
                ? 'bg-[linear-gradient(180deg,#64748b_0%,#334155_100%)] text-white shadow-[0_12px_22px_rgba(51,65,85,0.22)]'
                : 'bg-[linear-gradient(180deg,#475569_0%,#1e293b_100%)] text-white shadow-[0_12px_22px_rgba(15,23,42,0.24)]'
              : 'bg-[linear-gradient(180deg,#ea580c_0%,#9a3412_100%)] text-white shadow-[0_10px_20px_rgba(154,52,18,0.24)]';

          return (
            <div key={stu.id} className="flex flex-col items-center text-center min-w-0">
              {/* Floating Avatar Badge */}
              <div
                className={`mb-2 flex flex-col items-center ${isFirst ? 'lumio-float-slow' : ''}`}
              >
                <div
                  className={`w-10 h-10 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center font-extrabold text-sm sm:text-base border-2 shadow-md ${topCap} ${
                    isMe ? 'ring-2 ring-blue-500 ring-offset-2' : ''
                  }`}
                >
                  {isFirst ? (
                    <Crown className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <Medal className="w-5 h-5" aria-hidden="true" />
                  )}
                </div>
                <span className="mt-1.5 text-[11px] sm:text-xs font-bold text-slate-800 max-w-full truncate px-1">
                  {formatName(stu)}
                </span>
                <span className="text-[11px] font-extrabold font-mono text-blue-700">
                  {stu.totalScore}
                </span>
              </div>

              {/* 3D Podium Block (slanted top cap + deep front face) */}
              <div className="w-full relative">
                <div
                  className={`h-2.5 mx-1 rounded-t-lg border-x border-t opacity-95 [transform:perspective(200px)_rotateX(35deg)] ${topCap}`}
                />
                <div
                  className={`${height} -mt-1 w-full rounded-t-xl rounded-b-lg ${frontFace} flex flex-col items-center justify-center border-t border-white/30`}
                >
                  <span className="text-2xl sm:text-3xl font-extrabold font-mono leading-none drop-shadow-xs">
                    {rank}
                  </span>
                  <span className="text-[10px] font-semibold opacity-85 mt-1">
                    {isMe ? 'คุณ' : `อันดับ ${rank}`}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
