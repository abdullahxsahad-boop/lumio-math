import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { LoginUniverse2DFallback } from './LoginUniverse2DFallback';
import {
  detectWebGLCapability,
  UniverseErrorBoundary,
  usePrefersReducedMotion,
} from './useMotionAndWebGL';

const LazyLoginUniverse3D = lazy(() => import('./LoginUniverse3D'));

/**
 * Full-bleed cosmic backdrop for the LUMIO Login screen.
 * 1. Paints the lightweight 2D Math Universe immediately (Frame 1, zero blocking).
 * 2. Lazily mounts React Three Fiber 3D during browser idle time if WebGL is supported.
 * 3. Automatically keeps the 2D fallback on slow/low-memory devices, WebGL loss, or error.
 */
export const LoginUniverseBackdrop: React.FC = () => {
  const reducedMotion = usePrefersReducedMotion();
  const pointerRef = useRef({ x: 0, y: 0 });
  const [pointerState, setPointerState] = useState({ x: 0, y: 0 });
  const [shouldMount3D, setShouldMount3D] = useState(false);
  const [is3DReady, setIs3DReady] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  // Subtle mouse / touch parallax listener (zero layout thrash)
  useEffect(() => {
    if (reducedMotion) return;

    const updateFromClient = (clientX: number, clientY: number) => {
      const nx = (clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = (clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      pointerRef.current = { x: nx, y: ny };
      setPointerState({ x: nx, y: ny });
    };

    const onMouseMove = (event: MouseEvent) => updateFromClient(event.clientX, event.clientY);
    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (touch) updateFromClient(touch.clientX, touch.clientY);
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, [reducedMotion]);

  // Schedule lazy 3D mount AFTER the login form is painted & interactive
  useEffect(() => {
    if (!detectWebGLCapability()) return;

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(() => setShouldMount3D(true), { timeout: 600 });
      return () => win.cancelIdleCallback?.(idleId);
    }

    const timer = window.setTimeout(() => setShouldMount3D(true), 220);
    return () => window.clearTimeout(timer);
  }, []);

  const fallback = (
    <LoginUniverse2DFallback
      pointer={pointerState}
      reducedMotion={reducedMotion}
      isLoaded3D={false}
    />
  );

  return (
    <>
      <LoginUniverse2DFallback
        pointer={pointerState}
        reducedMotion={reducedMotion}
        isLoaded3D={is3DReady && !contextLost}
      />
      {shouldMount3D && !contextLost && (
        <UniverseErrorBoundary fallback={fallback}>
          <Suspense fallback={null}>
            <LazyLoginUniverse3D
              pointerRef={pointerRef}
              reducedMotion={reducedMotion}
              onReady={() => setIs3DReady(true)}
              onContextLost={() => {
                setContextLost(true);
                setIs3DReady(false);
              }}
            />
          </Suspense>
        </UniverseErrorBoundary>
      )}
    </>
  );
};
