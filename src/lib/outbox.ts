/**
 * Offline outbox: writes that could not reach the server wait here, in this
 * browser's localStorage, and are sent in order once the connection is back.
 * Only small JSON writes go in (new entries, habit taps), never credentials.
 */
import { authFetch } from './api.ts';

export interface OutboxItem {
  /** Local id; negative ids stand in for entries the server has not created yet. */
  localId: number;
  url: string;
  method: 'POST' | 'PUT' | 'PATCH';
  body: string;
  /** Writes with the same key replace each other (e.g. taps on one habit day). */
  key?: string;
  queuedAt: string;
}

const KEY = 'notchwork_outbox';
const EVENT = 'notchwork:outbox';

function read(): OutboxItem[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as OutboxItem[]) : [];
  } catch {
    return [];
  }
}

function write(items: OutboxItem[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Storage full or blocked: the item stays only in memory of this tab.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function outboxItems(): OutboxItem[] {
  return read();
}

export function enqueue(item: Omit<OutboxItem, 'queuedAt'>) {
  const rest = item.key ? read().filter((existing) => existing.key !== item.key) : read();
  write([...rest, { ...item, queuedAt: new Date().toISOString() }]);
}

export function clearOutbox() {
  write([]);
}

export function onOutboxChange(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

/** True when a fetch failed because there was no connection, not because the server said no. */
export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError || (typeof navigator !== 'undefined' && !navigator.onLine);
}

let flushing: Promise<number> | null = null;

/**
 * Sends queued writes in order. Stops at the first network failure and keeps
 * the rest. A write the server rejects (4xx) is dropped so it cannot block
 * the queue. Returns how many were sent.
 */
export function flushOutbox(): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    try {
      for (;;) {
        const [next] = read();
        if (!next) break;
        let res: Response;
        try {
          res = await authFetch(next.url, { method: next.method, body: next.body });
        } catch {
          break; // still offline
        }
        if (res.status >= 500) break; // server trouble: try again later
        write(read().filter((item) => !(item.localId === next.localId && item.queuedAt === next.queuedAt)));
        if (res.ok) sent++;
      }
    } finally {
      flushing = null;
    }
    return sent;
  })();
  return flushing;
}
