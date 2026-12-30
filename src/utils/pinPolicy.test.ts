import { describe, expect, it } from 'vitest';
import {
  generateStrongTemporaryPin,
  isWeakPin,
  validateStrongPin,
} from '../../supabase/functions/_shared/pinPolicy';

describe('pinPolicy', () => {
  it('rejects 1234, repeated, sequential, and common weak PINs', () => {
    const weakSamples = ['1234', '4321', '0000', '1111', '999999', '2345', '87654', '123456', '654321', '1212', '1122', '2580', '2026'];
    for (const pin of weakSamples) {
      expect(isWeakPin(pin), `expected ${pin} to be weak`).toBe(true);
      expect(validateStrongPin(pin)).toBe('WEAK_PIN');
    }
  });

  it('rejects invalid formats', () => {
    expect(validateStrongPin('')).toBe('INVALID_PIN_FORMAT');
    expect(validateStrongPin('123')).toBe('INVALID_PIN_FORMAT');
    expect(validateStrongPin('1234567')).toBe('INVALID_PIN_FORMAT');
    expect(validateStrongPin('12ab')).toBe('INVALID_PIN_FORMAT');
  });

  it('accepts strong 4-6 digit PINs', () => {
    const strongSamples = ['4829', '7531', '9042', '38194', '619482'];
    for (const pin of strongSamples) {
      expect(isWeakPin(pin), `expected ${pin} to be strong`).toBe(false);
      expect(validateStrongPin(pin)).toBeNull();
    }
  });

  it('generates 6-digit temporary PINs that pass strength checks', () => {
    for (let i = 0; i < 50; i++) {
      const pin = generateStrongTemporaryPin();
      expect(pin).toMatch(/^\d{6}$/);
      expect(isWeakPin(pin)).toBe(false);
    }
  });
});
