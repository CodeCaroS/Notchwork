import { beforeEach, describe, expect, it, vi } from 'vitest';

// Minimal browser stand-ins: the outbox only needs localStorage and events.
const store = new Map<string, string>();
const target = new EventTarget();
vi.stubGlobal('window', {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  },
  addEventListener: target.addEventListener.bind(target),
  removeEventListener: target.removeEventListener.bind(target),
  dispatchEvent: target.dispatchEvent.bind(target),
});
vi.stubGlobal('navigator', { onLine: true });

const { enqueue, flushOutbox, outboxItems, clearOutbox } = await import('../../src/lib/outbox.ts');

describe('offline outbox', () => {
  beforeEach(() => {
    clearOutbox();
    vi.restoreAllMocks();
  });

  it('keeps only the latest write per key', () => {
    enqueue({ localId: -1, key: 'habit:1:2026-12-21', url: '/api/habit-logs', method: 'PUT', body: '{"levelId":1}' });
    enqueue({ localId: -2, key: 'habit:1:2026-12-21', url: '/api/habit-logs', method: 'PUT', body: '{"levelId":2}' });
    enqueue({ localId: -3, url: '/api/entries', method: 'POST', body: '{}' });
    expect(outboxItems().map((i) => i.localId)).toEqual([-2, -3]);
  });

  it('sends in order and stops at the first network failure', async () => {
    enqueue({ localId: -1, url: '/api/entries', method: 'POST', body: '{"n":1}' });
    enqueue({ localId: -2, url: '/api/entries', method: 'POST', body: '{"n":2}' });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 201 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    expect(await flushOutbox()).toBe(1);
    expect(outboxItems().map((i) => i.localId)).toEqual([-2]);
  });

  it('drops a write the server rejects so it cannot block the queue', async () => {
    enqueue({ localId: -1, url: '/api/entries', method: 'POST', body: '{}' });
    enqueue({ localId: -2, url: '/api/entries', method: 'POST', body: '{"ok":true}' });
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('{}', { status: 400 }))
        .mockResolvedValueOnce(new Response('{}', { status: 201 })),
    );
    expect(await flushOutbox()).toBe(1);
    expect(outboxItems()).toEqual([]);
  });
});
