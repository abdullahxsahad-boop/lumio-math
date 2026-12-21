import { describe, expect, it } from 'vitest';
import { hashPin, verifyPin } from './pinHash';
import { getAuthoritativeAdminProfile, sanitizeSingleAdminUsers } from '../store/useAppStore';

describe('demo PIN hash', () => {
  it('verifies the same PIN and rejects a different PIN', () => {
    const stored = hashPin(' 1234 ');
    expect(verifyPin('1234', stored)).toBe(true);
    expect(verifyPin('4321', stored)).toBe(false);
  });

  it('does not store the PIN itself', () => {
    expect(hashPin('1234')).not.toContain('1234');
  });
});

describe('single administrator client guard', () => {
  it('keeps only the designated school administrator when duplicates exist', () => {
    const profiles = [
      { id: 'teacher', schoolId: 'school-a', role: 'teacher' as const, fullName: 'Teacher' },
      { id: 'admin-primary', schoolId: 'school-a', role: 'admin' as const, fullName: 'Primary' },
      { id: 'admin-other', schoolId: 'school-a', role: 'admin' as const, fullName: 'Other' },
      { id: 'admin-foreign', schoolId: 'school-b', role: 'admin' as const, fullName: 'Foreign' },
    ];
    expect(getAuthoritativeAdminProfile(profiles, 'school-a')?.id).toBe('admin-primary');
    expect(sanitizeSingleAdminUsers(profiles, 'school-a').map((profile) => profile.id)).toEqual(['teacher', 'admin-primary']);
  });
});
