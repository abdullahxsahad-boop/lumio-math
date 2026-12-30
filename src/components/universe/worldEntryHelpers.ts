export type WorldEntryKind = 'kindergarten' | 'primary' | 'secondary';

const SOUND_PREF_KEY = 'lumio_kindergarten_sound_enabled';

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getStorageKey(world: WorldEntryKind, studentId: string): string {
  return `lumio_flyin_${world}_${studentId}`;
}

/**
 * Returns true if the student already saw the full fly-in animation today.
 * Falls back to false if localStorage is unavailable.
 */
export function hasSeenWorldEntryToday(world: WorldEntryKind, studentId: string): boolean {
  try {
    return localStorage.getItem(getStorageKey(world, studentId)) === getTodayKey();
  } catch {
    return false;
  }
}

export function markWorldEntrySeenToday(world: WorldEntryKind, studentId: string): void {
  try {
    localStorage.setItem(getStorageKey(world, studentId), getTodayKey());
  } catch {
    // ignore storage quota or privacy-mode errors
  }
}

/**
 * Detects low-memory or data-saver devices so we automatically degrade fly-ins to a calm fade.
 */
export function isLowPowerDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return true;
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory < 2) return true;
  return false;
}

export function loadSoundPreference(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_PREF_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function saveSoundPreference(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

const PENTATONIC_FREQS = [523.25, 587.33, 659.25, 783.99, 880.0]; // C5 D5 E5 G5 A5

let sharedAudioCtx: AudioContext | null = null;

/**
 * Plays a soft, cheerful Web Audio chime with zero external audio files.
 * Safe no-op if the browser blocks autoplay or lacks Web Audio.
 */
export function playHappyChime(noteIndex = 0): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }

    const now = sharedAudioCtx.currentTime;
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(
      PENTATONIC_FREQS[Math.abs(noteIndex) % PENTATONIC_FREQS.length],
      now
    );
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.34);
  } catch {
    // ignore audio playback restrictions
  }
}

/**
 * Speaks a short Thai greeting via browser SpeechSynthesis when enabled.
 * Always fails silently if voices or API are unavailable.
 */
export function speakThaiGreeting(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'th-TH';
    utter.rate = 0.94;
    utter.pitch = 1.15;
    utter.volume = 0.9;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore
  }
}

export function stopThaiSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
