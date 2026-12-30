/**
 * Shared PIN strength policy used by both Supabase Edge Functions and the web UI.
 * Zero runtime dependencies so it works identically in Deno, Node/Vitest, and browsers.
 */

const COMMON_WEAK_PINS = new Set<string>([
  "1234",
  "4321",
  "0123",
  "1230",
  "3210",
  "12345",
  "54321",
  "01234",
  "123456",
  "654321",
  "012345",
  "1122",
  "2211",
  "1212",
  "2121",
  "1357",
  "2468",
  "1004",
  "2580",
  "0852",
  "1999",
  "2000",
  "2024",
  "2025",
  "2026",
  "112233",
  "121212",
  "123123",
  "000123",
]);

/** Returns true if the PIN is strictly consecutive ascending or descending digits (e.g. 2345, 87654). */
function isSequentialDigits(pin: string): boolean {
  let asc = true;
  let desc = true;
  for (let i = 1; i < pin.length; i++) {
    const diff = pin.charCodeAt(i) - pin.charCodeAt(i - 1);
    if (diff !== 1) asc = false;
    if (diff !== -1) desc = false;
  }
  return asc || desc;
}

/** Returns true if all digits are identical (e.g. 0000, 1111, 999999). */
function isRepeatedDigits(pin: string): boolean {
  return /^(\d)\1+$/.test(pin);
}

/** Returns true when a 4–6 digit PIN is considered weak/predictable and must be rejected or forced to change. */
export function isWeakPin(rawPin: string): boolean {
  const pin = rawPin.trim();
  if (!/^\d{4,6}$/.test(pin)) return true;
  if (COMMON_WEAK_PINS.has(pin)) return true;
  if (isRepeatedDigits(pin)) return true;
  if (isSequentialDigits(pin)) return true;
  return false;
}

export type PinPolicyErrorCode = "INVALID_PIN_FORMAT" | "WEAK_PIN";

/** Validates PIN format and strength; returns null if acceptable. */
export function validateStrongPin(rawPin: string): PinPolicyErrorCode | null {
  const pin = rawPin.trim();
  if (!/^\d{4,6}$/.test(pin)) return "INVALID_PIN_FORMAT";
  if (isWeakPin(pin)) return "WEAK_PIN";
  return null;
}

export function getPinPolicyErrorMessage(code: PinPolicyErrorCode): string {
  if (code === "WEAK_PIN") {
    return "PIN นี้เดาง่ายเกินไป (เช่น 1234, เลขซ้ำ หรือเลขเรียง) กรุณาตั้งตัวเลข 4–6 หลักที่ปลอดภัยกว่า";
  }
  return "PIN ต้องเป็นตัวเลข 4–6 หลัก";
}

/** Generates a cryptographically uniform random 6-digit PIN that satisfies isWeakPin() === false. */
export function generateStrongTemporaryPin(): string {
  const max = 1_000_000;
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buf = new Uint32Array(1);
  for (;;) {
    let value = limit;
    while (value >= limit) {
      crypto.getRandomValues(buf);
      value = buf[0];
    }
    const candidate = String(value % max).padStart(6, "0");
    if (!isWeakPin(candidate)) return candidate;
  }
}
