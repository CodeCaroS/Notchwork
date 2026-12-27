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

const { enqueue, flushOutbox, outboxItems, clearOutbox, newClientId, newLocalId } = await import('../../src/lib/outbox.ts');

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

    expect((await flushOutbox()).sent).toHaveLength(1);
    expect(outboxItems().map((i) => i.localId)).toEqual([-2]);
  });

  it.each([401, 403, 408, 429])('keeps everything when the server answers %i', async (status) => {
    enqueue({ localId: -1, url: '/api/entries', method: 'POST', body: '{}' });
    enqueue({ localId: -2, key: 'k', url: '/api/habit-logs', method: 'PUT', body: '{}' });
    const fetchMock = vi.fn().mockImplementation(async () => new Response('{}', { status }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await flushOutbox()).toEqual({ sent: [], rejected: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(outboxItems()).toHaveLength(2);
  });

  it('on server trouble holds back later entries but still sends writes with a key', async () => {
    enqueue({ localId: -1, url: '/api/entries', method: 'POST', body: '{"n":1}' });
    enqueue({ localId: -2, url: '/api/entries', method: 'POST', body: '{"n":2}' });
    enqueue({ localId: -3, key: 'habit', url: '/api/habit-logs', method: 'PUT', body: '{}' });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => new Response('{}', { status: url === '/api/entries' ? 500 : 200 })),
    );
    expect((await flushOutbox()).sent.map((i) => i.localId)).toEqual([-3]);
    expect(outboxItems().map((i) => i.localId)).toEqual([-1, -2]);
  });

  it('sends a newer tap that replaced the one on its way', async () => {
    const tap = (localId: number, body: string) =>
      enqueue({ localId, key: 'habit', url: '/api/habit-logs', method: 'PUT', body });
    tap(-1, 'old');
    const bodies: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
        bodies.push(String(init.body));
        if (bodies.length === 1) tap(-2, 'new');
        return new Response('{}', { status: 200 });
      }),
    );
    await flushOutbox();
    expect(bodies).toEqual(['old', 'new']);
    expect(outboxItems()).toEqual([]);
  });

  it('keeps writes in memory when the browser cannot store them, and gives unique ids', async () => {
    const setItem = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    enqueue({ localId: newLocalId(), url: '/api/entries', method: 'POST', body: '{}' });
    enqueue({ localId: newLocalId(), url: '/api/entries', method: 'POST', body: '{}' });
    expect(new Set(outboxItems().map((i) => i.localId)).size).toBe(2);
    setItem.mockRestore();
    expect(newClientId()).not.toBe(newClientId());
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
    expect((await flushOutbox()).sent).toHaveLength(1);
    expect(outboxItems()).toEqual([]);
  });
});
