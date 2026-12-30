import React, { useEffect, useState } from 'react';

/**
 * Tracks the user's OS/browser `prefers-reduced-motion` preference reactively.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/**
 * Safely checks whether WebGL is available and the device is not ultra-low-memory.
 * Never throws in headless browsers, old phones, or restricted GPU environments.
 */
export function detectWebGLCapability(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    if (nav.connection?.saveData) return false;
    if (typeof nav.deviceMemory === 'number' && nav.deviceMemory < 2) return false;

    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { powerPreference: 'low-power', failIfMajorPerformanceCaveat: true }) ||
      canvas.getContext('webgl', { powerPreference: 'low-power', failIfMajorPerformanceCaveat: true }) ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

interface BoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

/**
 * Catches runtime errors from the lazy 3D Canvas and falls back silently to 2D art.
 */
export class UniverseErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Intentionally silent: 2D cosmic fallback takes over cleanly.
  }

  render(): React.ReactNode {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}
