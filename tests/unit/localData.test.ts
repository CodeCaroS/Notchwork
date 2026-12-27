import { beforeEach, describe, expect, it, vi } from 'vitest';

function fakeStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  };
}
const localStorage = fakeStorage();
const sessionStorage = fakeStorage();
vi.stubGlobal('window', { localStorage, sessionStorage, dispatchEvent: () => true });

const { forgetReadableData, readDraft, readKnownUser, rememberUser, writeDraft } = await import(
  '../../src/lib/localData.ts'
);
const { enqueue, outboxItems } = await import('../../src/lib/outbox.ts');

describe('data kept in the browser', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    rememberUser('ann');
    writeDraft('2026-12-27', { content: 'secret', type: 'task', priority: false });
    enqueue({ localId: -1, url: '/api/entries', method: 'POST', body: '{}' });
    await forgetReadableData(); // the session expired
  });

  it('waits for the same person to come back', () => {
    expect(readKnownUser()).toBeNull();
    rememberUser('ann');
    expect(readDraft('2026-12-27')?.content).toBe('secret');
    expect(outboxItems()).toHaveLength(1);
  });

  it('is gone before another person can read it', () => {
    rememberUser('ben'); // synchronous: the journal opens right after this call
    expect(readDraft('2026-12-27')).toBeNull();
    expect(outboxItems()).toEqual([]);
  });
});
