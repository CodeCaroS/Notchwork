/** What this browser keeps for the signed-in person, besides the outbox itself. */
import type { EntryType, Locale, ThemeMode } from '../shared/types.ts';
import { clearOutbox } from './outbox.ts';

const API_CACHE = 'notchwork-api';
const USER_KEY = 'notchwork_user';
const OWNER_KEY = 'notchwork_outbox_owner';
const PREFS_KEY = 'notchwork_prefs_pending';
const DRAFTS_KEY = 'notchwork_drafts';

function readJson<T>(storage: () => Storage, key: string): T | null {
  try {
    const raw = storage().getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(storage: () => Storage, key: string, value: unknown) {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: works without, only not across a reload.
  }
}

const local = () => window.localStorage;
const session = () => window.sessionStorage;

export interface KnownUser {
  id: string;
}

/** The person signed in last, so the journal still opens when the session cannot be checked. */
export const readKnownUser = () => readJson<KnownUser>(local, USER_KEY);

export function rememberUser(id: string) {
  // Unsent writes belong to whoever typed them and never go to another account.
  const owner = readJson<string>(local, OWNER_KEY);
  if (owner !== null && owner !== id) void forgetLocalData();
  writeJson(local, USER_KEY, { id });
  writeJson(local, OWNER_KEY, id);
}

/**
 * The server says nobody is signed in (say the session expired): the readable
 * copy of the journal goes, unsent writes wait for the same person to return.
 */
export async function forgetReadableData() {
  writeJson(local, USER_KEY, null);
  try {
    await caches.delete(API_CACHE);
  } catch {
    // No Cache Storage (old browser or private mode): nothing to delete.
  }
}

/** Signed out or account deleted: forget everything. */
export async function forgetLocalData() {
  clearOutbox();
  writeJson(local, OWNER_KEY, null);
  writeJson(local, PREFS_KEY, null);
  writeJson(session, DRAFTS_KEY, null);
  await forgetReadableData();
}

export interface Preferences {
  locale?: Locale;
  theme?: ThemeMode;
  highContrastSymbols?: boolean;
}

/** Choices the server does not have yet: made offline or on the sign-in screen. */
export const readPendingPreferences = () => readJson<Preferences>(local, PREFS_KEY) ?? {};
export const writePendingPreferences = (prefs: Preferences) =>
  writeJson(local, PREFS_KEY, Object.keys(prefs).length > 0 ? prefs : null);

export interface Draft {
  content: string;
  type: EntryType;
  priority: boolean;
}

/** Each day's unsent line; survives changing the section and a reload. */
export function readDraft(date: string): Draft | null {
  return readJson<Record<string, Draft>>(session, DRAFTS_KEY)?.[date] ?? null;
}

/** Fired when a failed save puts a line back while no view of that day may be watching. */
export const DRAFT_RESTORED = 'notchwork:draft';

export function writeDraft(date: string, draft: Draft | null) {
  const drafts = readJson<Record<string, Draft>>(session, DRAFTS_KEY) ?? {};
  if (draft?.content) drafts[date] = draft;
  else delete drafts[date];
  writeJson(session, DRAFTS_KEY, Object.keys(drafts).length > 0 ? drafts : null);
}
