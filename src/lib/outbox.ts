/**
 * Offline outbox: writes that could not reach the server wait here, in this
 * browser's localStorage, and are sent in order once the connection is back.
 * Only small JSON writes go in (entries, habit taps, reflections), never credentials.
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

export interface FlushResult {
  sent: OutboxItem[];
  /** Refused by the server for good and dropped: tell the person. */
  rejected: OutboxItem[];
}

/** How often unsent writes, an unchecked session and failed loads are tried again. */
export const RETRY_MS = 30_000;

const KEY = 'notchwork_outbox';
const EVENT = 'notchwork:outbox';

// Used when localStorage is full or blocked: this tab still sends what it has.
let memory: OutboxItem[] | null = null;

function read(): OutboxItem[] {
  if (memory) return memory;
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
    memory = null;
  } catch {
    memory = items;
  }
  window.dispatchEvent(new Event(EVENT));
}

export function outboxItems(): OutboxItem[] {
  return read();
}

let lastLocalId = 0;
/** A negative id, unique in this tab, also for writes in the same millisecond. */
export function newLocalId(): number {
  lastLocalId = Math.min(lastLocalId - 1, -Date.now());
  return lastLocalId;
}

/** Names an entry for good, so the server saves it once however often it is sent. */
export function newClientId(): string {
  // randomUUID exists on https and localhost only.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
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

/** No answer to the write itself: signed out, timed out or too many requests. */
const TRY_LATER = new Set([401, 403, 408, 429]);

let flushing: Promise<FlushResult> | null = null;

/**
 * Sends queued writes in order. Without a connection, a session or free
 * requests it stops and keeps the rest. On server trouble it holds back later
 * entries, so they keep their order, but still sends writes with a key: those
 * do not depend on others. What the server refuses for good is dropped, so it
 * cannot block the queue, and reported.
 */
export function flushOutbox(): Promise<FlushResult> {
  if (flushing) return flushing;
  flushing = (async () => {
    const result: FlushResult = { sent: [], rejected: [] };
    const failed = new Set<number>();
    try {
      for (;;) {
        const next = read().find((item) => !failed.has(item.localId) && (item.key || failed.size === 0));
        if (!next) break;
        let res: Response;
        try {
          res = await authFetch(next.url, { method: next.method, body: next.body });
        } catch {
          break; // still offline
        }
        if (TRY_LATER.has(res.status)) break;
        if (res.status >= 500) {
          failed.add(next.localId);
          continue;
        }
        write(read().filter((item) => item.localId !== next.localId));
        (res.ok ? result.sent : result.rejected).push(next);
      }
    } finally {
      flushing = null;
    }
    return result;
  })();
  return flushing;
}
