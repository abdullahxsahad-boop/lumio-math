import React from 'react';

interface LoginUniverse2DFallbackProps {
  pointer: { x: number; y: number };
  reducedMotion: boolean;
  isLoaded3D?: boolean;
}

const ORBIT_TOKENS = [
  { label: 'π', angle: 24, radius: 34, size: 'text-xl sm:text-2xl', color: 'text-sky-200/80' },
  { label: '∑', angle: 95, radius: 39, size: 'text-lg sm:text-xl', color: 'text-cyan-200/75' },
  { label: '√x', angle: 162, radius: 36, size: 'text-sm sm:text-base', color: 'text-indigo-200/75' },
  { label: 'Δ', angle: 220, radius: 33, size: 'text-lg sm:text-xl', color: 'text-amber-200/80' },
  { label: '∞', angle: 292, radius: 38, size: 'text-xl sm:text-2xl', color: 'text-sky-100/75' },
  { label: 'x²+1', angle: 336, radius: 42, size: 'text-xs sm:text-sm', color: 'text-cyan-100/65' },
];

const STARS = [
  { top: '8%', left: '12%', size: 2, opacity: 0.7 },
  { top: '14%', left: '78%', size: 2.5, opacity: 0.85 },
  { top: '22%', left: '34%', size: 1.5, opacity: 0.55 },
  { top: '29%', left: '91%', size: 2, opacity: 0.65 },
  { top: '38%', left: '6%', size: 2, opacity: 0.6 },
  { top: '44%', left: '62%', size: 1.5, opacity: 0.45 },
  { top: '53%', left: '21%', size: 2.5, opacity: 0.75 },
  { top: '61%', left: '84%', size: 1.5, opacity: 0.6 },
  { top: '70%', left: '47%', size: 2, opacity: 0.5 },
  { top: '78%', left: '14%', size: 2, opacity: 0.7 },
  { top: '85%', left: '72%', size: 2.5, opacity: 0.8 },
  { top: '91%', left: '38%', size: 1.5, opacity: 0.55 },
];

/**
 * Instant, zero-dependency 2D Math Universe backdrop with LUMIO guiding beacon,
 * gentle SVG planets, orbital rings, and parallax equations.
 * Serves both as Frame-1 paint (before lazy 3D loads) and permanent no-WebGL fallback.
 */
export const LoginUniverse2DFallback: React.FC<LoginUniverse2DFallbackProps> = ({
  pointer,
  reducedMotion,
  isLoaded3D = false,
}) => {
  const tx = reducedMotion ? 0 : pointer.x * 16;
  const ty = reducedMotion ? 0 : pointer.y * 12;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none fixed inset-0 overflow-hidden transition-opacity duration-700 ${
        isLoaded3D ? 'opacity-35' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 22% 24%, rgba(56,189,248,0.22) 0%, transparent 42%), radial-gradient(circle at 78% 72%, rgba(99,102,241,0.2) 0%, transparent 44%), radial-gradient(circle at 50% 45%, #0c1c48 0%, #060d24 58%, #030714 100%)',
      }}
    >
      {/* Signature LUMIO Guiding Beacon */}
      <div
        className="absolute -top-24 left-[12%] h-[420px] w-[420px] rounded-full blur-3xl opacity-45 transition-transform duration-500 ease-out"
        style={{
          background:
            'radial-gradient(circle, rgba(125,211,252,0.5) 0%, rgba(37,99,235,0.22) 45%, transparent 72%)',
          transform: `translate3d(${tx * 0.6}px, ${ty * 0.6}px, 0)`,
        }}
      />

      {/* Crisp static/twinkling stars */}
      {STARS.map((star, idx) => (
        <span
          key={idx}
          className="absolute rounded-full bg-white"
          style={{
            top: star.top,
            left: star.left,
            width: star.size,
            height: star.size,
            opacity: star.opacity,
          }}
        />
      ))}

      {/* Procedural Orbital Geometry SVG */}
      <div
        className="absolute inset-0 flex items-center justify-start transition-transform duration-500 ease-out"
        style={{ transform: `translate3d(${tx}px, ${ty}px, 0)` }}
      >
        <svg
          viewBox="0 0 600 600"
          className="w-[520px] h-[520px] sm:w-[680px] sm:h-[680px] -ml-28 sm:-ml-20 opacity-50"
          fill="none"
        >
          <ellipse cx="300" cy="300" rx="220" ry="86" stroke="url(#lumioOrbit1)" strokeWidth="1.2" transform="rotate(-18 300 300)" />
          <ellipse cx="300" cy="300" rx="165" ry="62" stroke="url(#lumioOrbit2)" strokeWidth="1" transform="rotate(22 300 300)" strokeDasharray="6 8" />
          <circle cx="300" cy="300" r="96" stroke="rgba(125,211,252,0.22)" strokeWidth="1" />

          {/* Procedural ringed planet */}
          <g transform="translate(150 185)">
            <circle cx="0" cy="0" r="22" fill="url(#lumioPlanetA)" />
            <ellipse cx="0" cy="2" rx="38" ry="10" stroke="rgba(253,224,71,0.65)" strokeWidth="2.4" transform="rotate(-16)" />
          </g>

          {/* Procedural emerald moon */}
          <circle cx="468" cy="222" r="13" fill="url(#lumioPlanetB)" />

          {/* Floating geometric wireframe diamond */}
          <polygon
            points="430,395 454,420 430,452 406,420"
            stroke="rgba(165,180,252,0.65)"
            strokeWidth="1.5"
            fill="rgba(99,102,241,0.12)"
          />

          <defs>
            <linearGradient id="lumioOrbit1" x1="0" y1="0" x2="600" y2="600">
              <stop offset="0%" stopColor="rgba(56,189,248,0.65)" />
              <stop offset="50%" stopColor="rgba(129,140,248,0.15)" />
              <stop offset="100%" stopColor="rgba(253,224,71,0.45)" />
            </linearGradient>
            <linearGradient id="lumioOrbit2" x1="600" y1="0" x2="0" y2="600">
              <stop offset="0%" stopColor="rgba(167,243,208,0.45)" />
              <stop offset="100%" stopColor="rgba(56,189,248,0.1)" />
            </linearGradient>
            <radialGradient id="lumioPlanetA" cx="35%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="65%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#78350f" />
            </radialGradient>
            <radialGradient id="lumioPlanetB" cx="35%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#6ee7b7" />
              <stop offset="70%" stopColor="#059669" />
              <stop offset="100%" stopColor="#064e3b" />
            </radialGradient>
          </defs>
        </svg>
      </div>

      {/* Floating math symbols */}
      {!isLoaded3D &&
        ORBIT_TOKENS.map((tok, i) => {
          const rad = (tok.angle * Math.PI) / 180;
          const left = `${24 + Math.cos(rad) * tok.radius * 0.65}%`;
          const top = `${48 + Math.sin(rad) * tok.radius * 0.72}%`;
          return (
            <span
              key={i}
              className={`absolute font-mono font-bold ${tok.size} ${tok.color} hidden sm:inline-block transition-transform duration-500 ease-out`}
              style={{
                left,
                top,
                transform: `translate3d(${tx * (0.4 + (i % 3) * 0.25)}px, ${ty * (0.4 + (i % 2) * 0.3)}px, 0)`,
              }}
            >
              {tok.label}
            </span>
          );
        })}
    </div>
  );
};
