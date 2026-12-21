import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalStorageAdapter } from './dataRepository';

describe('LocalStorageAdapter', () => {
  const storage = new Map<string, string>();

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
  });

  it('loads the seed database and persists changes asynchronously', async () => {
    const repository = new LocalStorageAdapter();
    const initial = await repository.loadDatabaseAsync();
    expect(initial.school.id).toBe('sch-1');
    const changed = { ...initial, school: { ...initial.school, name: 'LUMIO test school' } };
    await repository.saveDatabaseAsync(changed);
    expect((await repository.loadDatabaseAsync()).school.name).toBe('LUMIO test school');
  });

  it('clears the saved demo session on sign out', async () => {
    const repository = new LocalStorageAdapter();
    repository.saveSessionUserId('demo-user');
    await repository.signOutAsync();
    expect(repository.loadSessionUserId()).toBeNull();
  });
});
