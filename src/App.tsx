import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { changeView } from '@codecaros/joinery-core/behaviors/view.js';
import { CalendarDays, CheckSquare, Grid3X3, LayoutGrid, ListTodo, Search, Settings } from 'lucide-react';
import { AppBar, BottomBar, Button, ConfirmDialog, Toast, UndoToast } from '@codecaros/joinery-react';
import { authFetch } from './lib/api.ts';
import { authClient, logOut } from './lib/auth-client.ts';
import type {
  BingoCell,
  CollectionWithItems,
  EntryStatus,
  EntryType,
  FutureMonthSummary,
  HabitWithDetails,
  JournalEntry,
  Locale,
  ThemeMode,
  UserProfile,
} from './shared/types.ts';
import { addDaysISO, formatDateISO, getMonthKey } from './shared/types.ts';
import { getTranslations } from './i18n/translations.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { TodayView } from './components/TodayView.tsx';
import { HabitsView } from './components/HabitsView.tsx';
import { MonthView } from './components/MonthView.tsx';
import { BingoView } from './components/BingoView.tsx';
import { CollectionsView } from './components/CollectionsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { HabitEditorModal } from './components/HabitEditorModal.tsx';
import { SearchModal } from './components/SearchModal.tsx';
import { LegalModal, type LegalDocType } from './components/LegalModal.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { ShortcutsDialog } from './components/ShortcutsDialog.tsx';
import {
  forgetLocalData,
  forgetReadableData,
  readKnownUser,
  readPendingPreferences,
  rememberUser,
  writePendingPreferences,
  type Preferences,
} from './lib/localData.ts';
import {
  enqueue,
  flushOutbox,
  isNetworkError,
  newClientId,
  newLocalId,
  onOutboxChange,
  outboxItems,
  RETRY_MS,
  type FlushResult,
} from './lib/outbox.ts';

/** Entries typed offline, shown in the day's log until the server has them. */
function pendingEntriesFor(dateISO: string): JournalEntry[] {
  return outboxItems()
    .filter((item) => item.method === 'POST' && item.url === '/api/entries')
    .map((item) => {
      const body = JSON.parse(item.body) as {
        entryDate: string;
        type: EntryType;
        content: string;
        status?: EntryStatus;
        priority?: boolean;
      };
      return {
        id: item.localId,
        entryDate: body.entryDate,
        type: body.type,
        status: body.status ?? 'open',
        priority: Boolean(body.priority),
        monthOnly: false,
        content: body.content,
        sortOrder: Number.MAX_SAFE_INTEGER,
        createdAt: item.queuedAt,
        updatedAt: item.queuedAt,
      };
    })
    .filter((entry) => entry.entryDate === dateISO);
}

interface HabitLogWrite {
  habitId: number;
  logDate: string;
  levelId: number | null;
  /** Missing: the note of that day stays as it is. */
  note?: string | null;
}

function withLog(habits: HabitWithDetails[], write: HabitLogWrite): HabitWithDetails[] {
  return habits.map((habit) => {
    if (habit.id !== write.habitId) return habit;
    const existing = habit.logs.find((log) => log.logDate === write.logDate);
    const others = habit.logs.filter((log) => log.logDate !== write.logDate);
    const note = write.note !== undefined ? write.note : (existing?.note ?? null);
    if (write.levelId === null && !note) return { ...habit, logs: others };
    return {
      ...habit,
      logs: [...others, { id: existing?.id ?? newLocalId(), habitId: habit.id, logDate: write.logDate, levelId: write.levelId, note }],
    };
  });
}

/** Habit taps the server does not have yet, laid over what it (or the offline copy) answered. */
function withPendingLogs(habits: HabitWithDetails[]): HabitWithDetails[] {
  return outboxItems()
    .filter((item) => item.url === '/api/habit-logs')
    .reduce((current, item) => withLog(current, JSON.parse(item.body) as HabitLogWrite), habits);
}

type ActiveTab = 'today' | 'habits' | 'month' | 'bingo' | 'collections' | 'account';
const TABS: ActiveTab[] = ['today', 'habits', 'month', 'bingo', 'collections', 'account'];

function tabFromHash(): ActiveTab | null {
  const tab = window.location.hash.slice(1) as ActiveTab;
  return TABS.includes(tab) ? tab : null;
}

const LOCALE_KEY = 'notchwork_locale';
const THEME_KEY = 'notchwork_theme';

function readStoredLocale(): Locale {
  try {
    const val = window.localStorage.getItem(LOCALE_KEY);
    if (val === 'en' || val === 'de') return val;
  } catch {
    // Ignore storage access issues
  }
  return 'de';
}

function readStoredTheme(): ThemeMode {
  try {
    const val = window.localStorage.getItem(THEME_KEY);
    if (val === 'dark' || val === 'light') return val;
  } catch {
    // Ignore storage access issues
  }
  return 'light';
}

/** Finds out who is signed in and opens that person's journal. */
export default function App() {
  const { data: session, error: sessionError, isPending: sessionPending, refetch: refetchSession } =
    authClient.useSession();
  // A failed check (offline, server restarting) says nothing about the session:
  // the person signed in last keeps their journal. Only an answer signs out.
  const [knownUser, setKnownUser] = useState(readKnownUser);
  const [checkedOnce, setCheckedOnce] = useState(false);
  const sessionUnknown = !session && (Boolean(sessionError) || (sessionPending && checkedOnce));
  const signedOut = !session && !sessionUnknown && !sessionPending;
  const confirmedUserId = session?.user.id ?? null;
  // A journal opens only once this browser's data belongs to that person, so
  // nothing another person left here is ever read into it.
  const switching = confirmedUserId !== null && confirmedUserId !== knownUser?.id;
  const userId = switching ? null : (confirmedUserId ?? (sessionUnknown ? (knownUser?.id ?? null) : null));
  const authReady = !switching && (!sessionPending || checkedOnce);
  useEffect(() => {
    if (!sessionPending) setCheckedOnce(true);
  }, [sessionPending]);

  useLayoutEffect(() => {
    if (!confirmedUserId) return;
    rememberUser(confirmedUserId);
    setKnownUser({ id: confirmedUserId });
  }, [confirmedUserId]);

  useEffect(() => {
    if (!signedOut) return;
    void forgetReadableData();
    setKnownUser(null);
  }, [signedOut]);

  // Ask again while it is unknown whether the session still holds.
  useEffect(() => {
    if (!sessionUnknown || sessionPending) return;
    const check = () => void refetchSession();
    const timer = window.setInterval(check, RETRY_MS);
    window.addEventListener('online', check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', check);
    };
  }, [sessionUnknown, sessionPending, refetchSession]);

  // The key gives every person a fresh journal: no state of one reaches the next.
  return (
    <Journal
      key={userId ?? 'signed-out'}
      userId={userId}
      authReady={authReady}
      onForgetUser={() => setKnownUser(null)}
    />
  );
}

interface JournalProps {
  userId: string | null;
  authReady: boolean;
  /** Signed out or account deleted. */
  onForgetUser: () => void;
}

function Journal({ userId, authReady, onForgetUser }: JournalProps) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [locale, setLocale] = useState<Locale>(readStoredLocale);
  const [theme, setTheme] = useState<ThemeMode>(readStoredTheme);
  const [highContrastSymbols, setHighContrastSymbols] = useState(false);

  const [activeTab, setActiveTabState] = useState<ActiveTab>(() => tabFromHash() ?? 'today');
  // Switching tabs slides like turning to another section of the journal:
  // tabs further right come in from the right (joinery changeView).
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  // `then` runs as soon as the new section is on the page, before it has slid in.
  const goToTab = useCallback((tab: ActiveTab, then?: () => void) => {
    const from = TABS.indexOf(activeTabRef.current);
    const to = TABS.indexOf(tab);
    if (from === to) {
      then?.();
      return;
    }
    const update = () => {
      flushSync(() => setActiveTabState(tab));
      then?.();
    };
    void changeView(update, {
      direction: to > from ? 'forward' : 'back',
    });
  }, []);
  const setActiveTab = useCallback(
    (tab: ActiveTab, then?: () => void) => {
      goToTab(tab, then);
      if (window.location.hash !== `#${tab}`) {
        window.history.pushState(null, '', `#${tab}`);
      }
    },
    [goToTab],
  );
  useEffect(() => {
    const onHash = () => {
      // Other targets, such as the skip link's #main, are places on this page.
      const tab = window.location.hash === '' ? 'today' : tabFromHash();
      if (tab) goToTab(tab);
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, [goToTab]);
  const [selectedDate, setSelectedDateState] = useState<string>(() => formatDateISO(new Date()));
  // Turning the page to another day slides forward or back, like leafing through the journal.
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const setSelectedDate = useCallback((next: string | ((current: string) => string)) => {
    const current = selectedDateRef.current;
    const target = typeof next === 'function' ? next(current) : next;
    if (target === current) return;
    void changeView(() => flushSync(() => setSelectedDateState(target)), {
      direction: target > current ? 'forward' : 'back',
    });
  }, []);
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getMonthKey(formatDateISO(new Date())));

  const [dayEntries, setDayEntries] = useState<JournalEntry[]>([]);
  const [monthEntries, setMonthEntries] = useState<JournalEntry[]>([]);
  const [openBacklog, setOpenBacklog] = useState<JournalEntry[]>([]);
  const [futureMonths, setFutureMonths] = useState<FutureMonthSummary[]>([]);
  const [habits, setHabits] = useState<HabitWithDetails[]>([]);
  const [bingoCells, setBingoCells] = useState<BingoCell[]>([]);
  const [collections, setCollections] = useState<CollectionWithItems[]>([]);

  const [loadingDay, setLoadingDay] = useState(false);
  const [loadingHabits, setLoadingHabits] = useState(false);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [loadingBingo, setLoadingBingo] = useState(false);
  const [loadingCollections, setLoadingCollections] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    id: number;
    text: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  const [editingHabit, setEditingHabit] = useState<HabitWithDetails | null | undefined>(undefined);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);

  const t = getTranslations(locale);
  // For loaders and effects: they need the words, but must not run again when the language changes.
  const tRef = useRef(t);
  tRef.current = t;

  // One toast at a time, shown with joinery's Toast, or UndoToast when it
  // offers an action. A new message replaces the old one and restarts the time.
  const showToast = useCallback(
    (msg: string, action?: { label: string; onClick: () => void }) => {
      setToast({
        id: Date.now(),
        text: msg,
        actionLabel: action?.label,
        onAction: action?.onClick,
      });
    },
    [],
  );

  // Keyboard: Cmd/Ctrl+K search, plus a few single keys for rapid logging
  // (never while typing in a field). ? lists them.
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  useEffect(() => {
    if (!userId) return;
    const tabs: ActiveTab[] = ['today', 'habits', 'month', 'bingo', 'collections'];
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((open) => !open);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (document.querySelector('[role="dialog"], dialog[open]') && e.key !== 'Escape') return;

      const key = e.key;
      if (key === '?') {
        setShortcutsOpen((open) => !open);
      } else if (key === 'Escape') {
        setShortcutsOpen(false);
        return;
      } else if (key === 'n' || key === '/') {
        setActiveTab('today', () => document.getElementById('nw-new-line')?.focus());
      } else if (key === 't') {
        setActiveTab('today');
        setSelectedDate(formatDateISO(new Date()));
      } else if (key === 'j' || key === 'ArrowLeft') {
        setSelectedDate((d) => addDaysISO(d, -1));
      } else if (key === 'k' || key === 'ArrowRight') {
        setSelectedDate((d) => addDaysISO(d, 1));
      } else if (/^[1-5]$/.test(key)) {
        setActiveTab(tabs[Number(key) - 1]);
      } else {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [userId]);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.dataset.scheme = theme; // joinery's light/dark switch
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  // Sync <html lang>
  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      window.localStorage.setItem(LOCALE_KEY, locale);
    } catch {
      // Ignore
    }
  }, [locale]);

  // Send writes from the offline outbox when the connection comes back.
  const [outboxCount, setOutboxCount] = useState(() => outboxItems().length);
  useEffect(() => onOutboxChange(() => setOutboxCount(outboxItems().length)), []);

  const sendPreferences = useCallback(async () => {
    const patch = readPendingPreferences();
    try {
      const res = await authFetch('/api/me', { method: 'PATCH', body: JSON.stringify(patch) });
      if (!res.ok) return;
      const data = (await res.json()) as { user: UserProfile };
      // Changed again meanwhile? Then that newer choice is on its way itself.
      if (JSON.stringify(readPendingPreferences()) !== JSON.stringify(patch)) return;
      writePendingPreferences({});
      setProfile(data.user);
    } catch (err) {
      console.error(err); // offline: sent with the next start
    }
  }, []);

  const loadProfile = useCallback(async () => {
    try {
      const res = await authFetch('/api/me');
      if (!res.ok) throw new Error('Failed to load profile');
      const data = (await res.json()) as { user: UserProfile };
      const pending = readPendingPreferences();
      const user = { ...data.user, ...pending };
      setProfile(user);
      setLocale(user.locale);
      setTheme(user.theme);
      setHighContrastSymbols(user.highContrastSymbols);
      if (Object.keys(pending).length > 0) void sendPreferences();
    } catch (err) {
      console.error(err);
      setBannerError(tRef.current.common.errorGeneric);
    }
  }, [sendPreferences]);

  // Only the newest day load may write its result. Without this, a slower answer
  // for an earlier day (say today) lands after the one for the day now open and
  // shows today's entries on that day.
  const dayLoadSeq = useRef(0);
  const loadDayEntries = useCallback(
    async (dateISO: string) => {
      const seq = ++dayLoadSeq.current;
      const isCurrent = () => seq === dayLoadSeq.current;
      setLoadingDay(true);
      // The page turns at once: no other day's lines under this day's title.
      setDayEntries((prev) => (prev.every((e) => e.entryDate === dateISO) ? prev : []));
      try {
        const res = await authFetch(`/api/entries?date=${encodeURIComponent(dateISO)}`);
        if (!res.ok) throw new Error('Failed to fetch entries');
        const data = (await res.json()) as { entries: JournalEntry[] };
        if (!isCurrent()) return;
        // Belt and braces: never show entries that belong to another day.
        setDayEntries([
          ...data.entries.filter((e) => e.entryDate === dateISO),
          ...pendingEntriesFor(dateISO),
        ]);
      } catch (err) {
        if (!isCurrent()) return;
        console.error(err);
        setDayEntries((prev) => [...prev.filter((e) => e.id > 0), ...pendingEntriesFor(dateISO)]);
        if (!isNetworkError(err)) {
          setBannerError(tRef.current.common.errorGeneric);
        }
      } finally {
        if (isCurrent()) setLoadingDay(false);
      }
    },
    [],
  );

  // Habits come with the logs of every year on screen: the year picker, the open
  // day and the last seven days can be in different ones. One more year before
  // them keeps a streak going across New Year.
  // While a year is typed, the date field reports 0002, 0020 and so on: skip those.
  const habitYears = [selectedYear, Number(selectedDate.slice(0, 4)), new Date().getFullYear()].filter(
    (year) => year >= 1900 && year <= 2200,
  );
  const habitFrom = `${Math.min(...habitYears) - 1}-01-01`;
  const habitTo = `${Math.max(...habitYears)}-12-31`;
  const habitLoadSeq = useRef(0);
  const loadHabits = useCallback(async () => {
    const seq = ++habitLoadSeq.current;
    setLoadingHabits(true);
    try {
      const res = await authFetch(`/api/habits?from=${habitFrom}&to=${habitTo}`);
      if (!res.ok) throw new Error('Failed to fetch habits');
      const data = (await res.json()) as { habits: HabitWithDetails[] };
      if (seq === habitLoadSeq.current) setHabits(withPendingLogs(data.habits));
    } catch (err) {
      if (seq !== habitLoadSeq.current) return;
      console.error(err);
      setBannerError(tRef.current.common.errorGeneric);
    } finally {
      if (seq === habitLoadSeq.current) setLoadingHabits(false);
    }
  }, [habitFrom, habitTo]);

  const monthLoadSeq = useRef(0);
  const bingoLoadSeq = useRef(0);
  const loadMonthData = useCallback(
    async (monthKey: string) => {
      const seq = ++monthLoadSeq.current;
      setLoadingMonth(true);
      try {
        const firstOfMonth = `${monthKey}-01`;
        const currentMonthKey = formatDateISO(new Date()).slice(0, 7);
        const [monthRes, openRes, futureRes] = await Promise.all([
          authFetch(`/api/entries?month=${encodeURIComponent(monthKey)}`),
          authFetch(`/api/entries/open?before=${encodeURIComponent(firstOfMonth)}`),
          authFetch(`/api/future?start=${encodeURIComponent(currentMonthKey)}`),
        ]);
        if (!monthRes.ok || !openRes.ok || !futureRes.ok) throw new Error('Failed to fetch month');
        const mData = (await monthRes.json()) as { entries: JournalEntry[] };
        const oData = (await openRes.json()) as { entries: JournalEntry[] };
        const fData = (await futureRes.json()) as { months: FutureMonthSummary[] };
        if (seq !== monthLoadSeq.current) return;
        setMonthEntries(mData.entries);
        setOpenBacklog(oData.entries);
        setFutureMonths(fData.months);
      } catch (err) {
        if (seq !== monthLoadSeq.current) return;
        console.error(err);
        setBannerError(tRef.current.common.errorGeneric);
      } finally {
        if (seq === monthLoadSeq.current) setLoadingMonth(false);
      }
    },
    [],
  );

  const loadBingo = useCallback(
    async (year: number) => {
      const seq = ++bingoLoadSeq.current;
      setLoadingBingo(true);
      setBingoCells((prev) => prev.filter((cell) => cell.year === year));
      try {
        const res = await authFetch(`/api/bingo?year=${year}`);
        if (!res.ok) throw new Error('Failed to fetch bingo');
        const data = (await res.json()) as { cells: BingoCell[] };
        if (seq !== bingoLoadSeq.current) return;
        setBingoCells(data.cells);
      } catch (err) {
        if (seq !== bingoLoadSeq.current) return;
        console.error(err);
        setBannerError(tRef.current.common.errorGeneric);
      } finally {
        if (seq === bingoLoadSeq.current) setLoadingBingo(false);
      }
    },
    [],
  );

  const loadCollections = useCallback(async () => {
    setLoadingCollections(true);
    try {
      const res = await authFetch('/api/collections');
      if (!res.ok) throw new Error('Failed to fetch collections');
      const data = (await res.json()) as { collections: CollectionWithItems[] };
      setCollections(data.collections);
    } catch (err) {
      console.error(err);
      setBannerError(tRef.current.common.errorGeneric);
    } finally {
      setLoadingCollections(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    setBannerError(null);
    void loadProfile();
  }, [userId, loadProfile]);

  useEffect(() => {
    if (!userId) return;
    void loadDayEntries(selectedDate);
  }, [userId, selectedDate, loadDayEntries]);

  useEffect(() => {
    if (!userId) return;
    void loadHabits();
  }, [userId, loadHabits]);

  useEffect(() => {
    if (!userId || activeTab !== 'month') return;
    void loadMonthData(selectedMonth);
  }, [userId, activeTab, selectedMonth, loadMonthData]);

  useEffect(() => {
    if (!userId || activeTab !== 'bingo') return;
    void loadBingo(selectedYear);
  }, [userId, activeTab, selectedYear, loadBingo]);

  useEffect(() => {
    if (!userId || activeTab !== 'collections') return;
    void loadCollections();
  }, [userId, activeTab, loadCollections]);

  // Preference mutations
  const persistPreferences = async (patch: Preferences) => {
    writePendingPreferences({ ...readPendingPreferences(), ...patch });
    if (userId) await sendPreferences();
  };

  const handleChangeLocale = (next: Locale) => {
    setLocale(next);
    void persistPreferences({ locale: next });
  };

  const handleChangeTheme = (next: ThemeMode) => {
    setTheme(next);
    void persistPreferences({ theme: next });
  };

  const handleToggleHighContrast = () => {
    const next = !highContrastSymbols;
    setHighContrastSymbols(next);
    void persistPreferences({ highContrastSymbols: next });
  };

  // Entry mutations
  const reloadAfterSync = useRef<() => Promise<unknown>>(async () => undefined);
  reloadAfterSync.current = () => Promise.all([loadDayEntries(selectedDate), loadHabits()]);

  /** Sends what waits in the outbox and says so when something was refused. */
  const syncOutbox = useCallback(async (): Promise<FlushResult> => {
    const result = await flushOutbox();
    const entryMoved = [...result.sent, ...result.rejected].some((item) => item.url === '/api/entries');
    if (entryMoved || result.rejected.length > 0) await reloadAfterSync.current();
    if (result.rejected.length > 0) {
      // Show the refused text, so it can be typed again.
      const texts = result.rejected.flatMap((item) => {
        const body = JSON.parse(item.body) as Record<string, unknown>;
        return [body.content, body.morning, body.evening, body.note].filter(
          (text): text is string => typeof text === 'string' && text !== '',
        );
      });
      setBannerError([tRef.current.common.syncRejected, ...texts].join(' '));
    }
    return result;
  }, []);

  useEffect(() => {
    if (!userId) return;
    const flush = async () => {
      if (outboxItems().length === 0 || document.visibilityState === 'hidden') return;
      const { sent } = await syncOutbox();
      if (sent.length > 0) showToast(tRef.current.common.synced);
    };
    void flush();
    const timer = window.setInterval(flush, RETRY_MS);
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, [userId, showToast, syncOutbox]);

  /** Adds an entry to the open page, if it belongs there and is not on it yet. */
  const showEntry = (entry: JournalEntry) => {
    if (entry.entryDate !== selectedDateRef.current) return;
    setDayEntries((prev) => (prev.some((e) => e.id === entry.id) ? prev : [...prev, entry]));
  };

  const handleAddEntry = async (payload: {
    entryDate: string;
    type: EntryType;
    content: string;
    priority: boolean;
    status?: EntryStatus;
  }): Promise<JournalEntry | null> => {
    const body = JSON.stringify({ ...payload, clientId: newClientId() });
    try {
      const res = await authFetch('/api/entries', {
        method: 'POST',
        body,
      });
      if (!res.ok) throw new Error('Create failed');
      const data = (await res.json()) as { entry: JournalEntry };
      showEntry(data.entry);
      return data.entry;
    } catch (err) {
      if (isNetworkError(err)) {
        // Offline: keep the entry in the outbox and show it right away.
        const localId = newLocalId();
        enqueue({ localId, url: '/api/entries', method: 'POST', body });
        const pending = pendingEntriesFor(payload.entryDate).find((e) => e.id === localId) ?? null;
        if (pending) showEntry(pending);
        showToast(t.common.savedOffline);
        return pending;
      }
      console.error(err);
      // With the text: its field may hold another line by now.
      setBannerError(`${t.common.errorGeneric} ${payload.content}`);
      return null;
    }
  };

  const handleUpdateEntry = async (
    id: number,
    patch: { content?: string; status?: EntryStatus; priority?: boolean; entryDate?: string },
  ): Promise<boolean> => {
    try {
      const res = await authFetch(`/api/entries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Update failed');
      const data = (await res.json()) as { entry: JournalEntry };
      setDayEntries((prev) => prev.map((e) => (e.id === id ? data.entry : e)));
      return true;
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
      return false;
    }
  };

  const handleMigrateEntryTomorrow = async (entry: JournalEntry) => {
    const today = formatDateISO(new Date());
    // From a past page, tomorrow is still the day after today.
    const tomorrow = addDaysISO(entry.entryDate > today ? entry.entryDate : today, 1);
    try {
      const res = await authFetch('/api/entries/migrate-bulk', {
        method: 'POST',
        body: JSON.stringify({ taskIds: [entry.id], targetDate: tomorrow }),
      });
      if (!res.ok) throw new Error('Migrate failed');
      setDayEntries((prev) =>
        prev.map((e) => (e.id === entry.id ? { ...e, status: 'migrated' } : e)),
      );
      showToast(t.today.migrateTomorrow);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handleDeleteEntry = async (id: number) => {
    const deleted = dayEntries.find((e) => e.id === id);
    try {
      const res = await authFetch(`/api/entries/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      // At once, so the view can move the focus off the removed line.
      flushSync(() => setDayEntries((prev) => prev.filter((e) => e.id !== id)));
      if (deleted) {
        showToast(t.today.deletedToast, {
          label: t.common.undo,
          onClick: () => {
            void handleAddEntry({
              entryDate: deleted.entryDate,
              type: deleted.type,
              content: deleted.content,
              priority: deleted.priority,
              status: deleted.status,
            });
          },
        });
      }
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handleMigrateBulk = async (taskIds: number[], targetDate: string) => {
    try {
      const res = await authFetch('/api/entries/migrate-bulk', {
        method: 'POST',
        body: JSON.stringify({ taskIds, targetDate }),
      });
      if (!res.ok) throw new Error('Bulk migrate failed');
      await Promise.all([loadMonthData(selectedMonth), loadDayEntries(selectedDate)]);
      showToast(t.month.migratedToast);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handleScheduleTask = async (taskId: number, targetDate: string) => {
    try {
      const res = await authFetch('/api/entries/migrate-bulk', {
        method: 'POST',
        body: JSON.stringify({ taskIds: [taskId], targetDate, as: 'scheduled' }),
      });
      if (!res.ok) throw new Error('Schedule failed');
      await Promise.all([loadMonthData(selectedMonth), loadDayEntries(selectedDate)]);
      showToast(t.month.scheduledToast);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handleAddMonthTask = async (
    monthKey: string,
    content: string,
    restore?: Pick<JournalEntry, 'type' | 'status' | 'priority'>,
  ): Promise<boolean> => {
    try {
      const res = await authFetch('/api/entries', {
        method: 'POST',
        body: JSON.stringify({ entryDate: `${monthKey}-01`, type: 'task', ...restore, content, monthOnly: true }),
      });
      if (!res.ok) throw new Error('Create failed');
      await loadMonthData(selectedMonth);
      return true;
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
      return false;
    }
  };

  const handleUpdateMonthTask = async (
    taskId: number,
    patch: { content?: string; status?: EntryStatus },
  ): Promise<boolean> => {
    const saved = await handleUpdateEntry(taskId, patch);
    if (saved) await loadMonthData(selectedMonth);
    return saved;
  };

  const handleDeleteMonthTask = async (task: JournalEntry) => {
    try {
      const res = await authFetch(`/api/entries/${task.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      flushSync(() => setMonthEntries((prev) => prev.filter((e) => e.id !== task.id)));
      showToast(t.today.deletedToast, {
        label: t.common.undo,
        onClick: () => {
          const { type, status, priority } = task;
          void handleAddMonthTask(task.entryDate.slice(0, 7), task.content, { type, status, priority });
        },
      });
      void loadMonthData(selectedMonth);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handlePlaceOnDay = async (taskId: number, dateISO: string) => {
    try {
      const res = await authFetch(`/api/entries/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ entryDate: dateISO, monthOnly: false }),
      });
      if (!res.ok) throw new Error('Place failed');
      await Promise.all([loadMonthData(selectedMonth), loadDayEntries(selectedDate)]);
      showToast(t.month.placedToast);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handleCancelTask = async (taskId: number) => {
    try {
      const res = await authFetch(`/api/entries/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'cancelled' }),
      });
      if (!res.ok) throw new Error('Cancel failed');
      await Promise.all([loadMonthData(selectedMonth), loadDayEntries(selectedDate)]);
      showToast(t.month.struckToast);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  // Habit mutations
  const handleSetHabitLog = async (
    habitId: number,
    dateISO: string,
    levelId: number | null,
    note?: string | null,
  ) => {
    const key = `habit:${habitId}:${dateISO}`;
    // A tap that still waits may carry a note; the new tap must not drop it.
    const waiting = outboxItems().find((item) => item.key === key);
    const write: HabitLogWrite = {
      ...(waiting ? (JSON.parse(waiting.body) as HabitLogWrite) : {}),
      habitId,
      logDate: dateISO,
      levelId,
      ...(note !== undefined ? { note } : {}),
    };
    setHabits((prev) => withLog(prev, write));

    // Every tap goes through the outbox: one queue, so an older tap can never
    // arrive after a newer one.
    const localId = newLocalId();
    enqueue({ localId, key, url: '/api/habit-logs', method: 'PUT', body: JSON.stringify(write) });
    const { rejected } = await syncOutbox();
    if (rejected.some((item) => item.localId === localId)) return;
    const stillWaiting = outboxItems().some((item) => item.localId === localId);
    showToast(stillWaiting ? t.common.savedOffline : t.common.saved);
  };

  const handleSaveHabit = async (payload: {
    id?: number;
    name: string;
    description: string | null;
    archived?: boolean;
    levels: Array<{ id?: number; label: string; color: string; symbol: string }>;
  }) => {
    const url = payload.id ? `/api/habits/${payload.id}` : '/api/habits';
    const method = payload.id ? 'PATCH' : 'POST';
    const res = await authFetch(url, {
      method,
      body: JSON.stringify({
        name: payload.name,
        description: payload.description,
        archived: payload.archived,
        levels: payload.levels,
      }),
    });
    if (!res.ok) throw new Error('Save habit failed');
    await loadHabits();
    showToast(t.common.saved);
  };

  const handleDeleteHabit = async (habitId: number) => {
    const res = await authFetch(`/api/habits/${habitId}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Delete habit failed');
    setHabits((prev) => prev.filter((h) => h.id !== habitId));
  };

  const handleCreateStarterHabits = async () => {
    try {
      const res = await authFetch('/api/habits/starter', {
        method: 'POST',
        body: JSON.stringify({ locale }),
      });
      if (!res.ok) throw new Error('Starter habits failed');
      await loadHabits();
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  // Bingo mutations
  const handleSaveBingoCell = async (cell: BingoCell): Promise<boolean> => {
    const prev = bingoCells;
    setBingoCells((current) => {
      const filtered = current.filter((c) => c.position !== cell.position);
      return [...filtered, cell].sort((a, b) => a.position - b.position);
    });
    try {
      const res = await authFetch('/api/bingo/cell', {
        method: 'PUT',
        body: JSON.stringify({
          year: cell.year,
          position: cell.position,
          title: cell.title,
          note: cell.note,
          completed: cell.completed,
          completedAt: cell.completedAt,
          isFree: cell.isFree,
        }),
      });
      if (!res.ok) throw new Error('Save cell failed');
      const data = (await res.json()) as { cell: BingoCell };
      setBingoCells((current) => {
        const filtered = current.filter((c) => c.position !== data.cell.position);
        return [...filtered, data.cell].sort((a, b) => a.position - b.position);
      });
      return true;
    } catch (err) {
      console.error(err);
      setBingoCells(prev);
      setBannerError(t.common.errorGeneric);
      return false;
    }
  };

  const handleSaveBingoBulk = async (year: number, nextCells: BingoCell[]): Promise<boolean> => {
    try {
      const res = await authFetch('/api/bingo/bulk', {
        method: 'PUT',
        body: JSON.stringify({
          year,
          cells: nextCells.map((c) => ({
            position: c.position,
            title: c.title,
            note: c.note,
            completed: c.completed,
            completedAt: c.completedAt,
            isFree: c.isFree,
          })),
        }),
      });
      if (!res.ok) throw new Error('Bulk bingo failed');
      const data = (await res.json()) as { cells: BingoCell[] };
      setBingoCells(data.cells);
      showToast(t.common.saved);
      return true;
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
      return false;
    }
  };

  const handleFillBingo = async (year: number, titles: string[], freeCenter: boolean): Promise<boolean> => {
    try {
      const res = await authFetch('/api/bingo/fill', {
        method: 'POST',
        body: JSON.stringify({ year, titles, freeCenter, today: formatDateISO(new Date()) }),
      });
      // Another device filled squares meanwhile: show them, so the picker offers what is left.
      if (res.status === 409) await loadBingo(year);
      if (!res.ok) return false;
      const data = (await res.json()) as { cells: BingoCell[] };
      setBingoCells(data.cells);
      showToast(t.common.saved);
      return true;
    } catch (err) {
      console.error(err);
      return false;
    }
  };

  const handleClearBingoYear = async (year: number) => {
    try {
      const res = await authFetch(`/api/bingo/${year}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Clear bingo failed');
      setBingoCells([]);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  // Collection mutations
  const handleCreateCollection = async (title: string, description: string | null, items: string[] = []) => {
    try {
      const res = await authFetch('/api/collections', {
        method: 'POST',
        body: JSON.stringify({ title, description, items }),
      });
      if (!res.ok) throw new Error('Create collection failed');
      const data = (await res.json()) as { collection: CollectionWithItems };
      setCollections((prev) => [...prev, data.collection]);
      return data.collection.id;
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
      return null;
    }
  };

  const handleDeleteCollection = async (id: number) => {
    try {
      const res = await authFetch(`/api/collections/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete collection failed');
      setCollections((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handleAddCollectionItem = async (collectionId: number, content: string): Promise<boolean> => {
    try {
      const res = await authFetch(`/api/collections/${collectionId}/items`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      });
      if (!res.ok) throw new Error('Add item failed');
      const data = (await res.json()) as {
        item: CollectionWithItems['items'][number];
      };
      setCollections((prev) =>
        prev.map((c) => (c.id === collectionId ? { ...c, items: [...c.items, data.item] } : c)),
      );
      return true;
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
      return false;
    }
  };

  const handleToggleCollectionItem = async (itemId: number, done: boolean) => {
    try {
      const res = await authFetch(`/api/collection-items/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({ done }),
      });
      if (!res.ok) throw new Error('Toggle item failed');
      setCollections((prev) =>
        prev.map((c) => ({
          ...c,
          items: c.items.map((item) => (item.id === itemId ? { ...item, done } : item)),
        })),
      );
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handleDeleteCollectionItem = async (itemId: number) => {
    try {
      const res = await authFetch(`/api/collection-items/${itemId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete item failed');
      setCollections((prev) =>
        prev.map((c) => ({
          ...c,
          items: c.items.filter((item) => item.id !== itemId),
        })),
      );
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handleSendItemToToday = async (content: string) => {
    const today = formatDateISO(new Date());
    const created = await handleAddEntry({ entryDate: today, type: 'task', content, priority: false });
    if (created && created.id > 0) showToast(t.collections.sentToToday);
  };

  const handleLoadStarterCollections = async () => {
    try {
      const res = await authFetch('/api/collections/starter', {
        method: 'POST',
        body: JSON.stringify({ locale }),
      });
      if (!res.ok) throw new Error('Starter collections failed');
      const data = (await res.json()) as { collections: CollectionWithItems[] };
      setCollections(data.collections);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  // Export download
  const handleExport = async (format: 'markdown' | 'json') => {
    try {
      const res = await authFetch(`/api/export?format=${format}`);
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const ext = format === 'markdown' ? 'md' : 'json';
      a.download = `notchwork-export-${formatDateISO(new Date())}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(t.account.exportStarted);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  // Forget the local copy only once the server has ended the session.
  const signOut = async () => {
    try {
      const { error } = await logOut();
      if (error) throw new Error('Sign-out failed');
      onForgetUser();
      await forgetLocalData();
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  // Delete account permanently
  const handleDeleteAccount = async () => {
    try {
      const res = await authFetch('/api/account', { method: 'DELETE' });
      if (!res.ok) throw new Error('Account deletion failed');
      onForgetUser();
      await forgetLocalData();
      // The server already removed the session; refresh the client state.
      await authClient.getSession({ query: { disableCookieCache: true } }).catch(() => undefined);
      authClient.$store.notify('$sessionSignal');
      setActiveTab('today');
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-ink-muted text-sm">
        {t.common.loading}
      </div>
    );
  }

  if (!userId) {
    return (
      <>
        <AuthScreen
          locale={locale}
          theme={theme}
          onChangeLocale={handleChangeLocale}
          onToggleTheme={() => handleChangeTheme(theme === 'dark' ? 'light' : 'dark')}
          onOpenLegal={setLegalDoc}
        />
        {legalDoc && <LegalModal locale={locale} doc={legalDoc} onClose={() => setLegalDoc(null)} />}
        <OfflineIndicator locale={locale} pending={outboxCount} />
      </>
    );
  }

  const navItems: Array<{ id: ActiveTab; label: string; icon: typeof CheckSquare }> = [
    { id: 'today', label: t.nav.today, icon: CheckSquare },
    { id: 'habits', label: t.nav.habits, icon: Grid3X3 },
    { id: 'month', label: t.nav.month, icon: CalendarDays },
    { id: 'bingo', label: t.nav.bingo, icon: LayoutGrid },
    { id: 'collections', label: t.nav.collections, icon: ListTodo },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      <div className="sticky top-0 z-30 bg-canvas/95 backdrop-blur-sm no-print">
        <AppBar
          className="nw-appbar mx-auto max-w-6xl px-4 sm:px-6 lg:px-8"
          title={t.brand}
          home="#today"
          navLabel={t.nav.label}
          skipLabel={t.nav.skip}
          items={navItems.map((item) => ({
            href: `#${item.id}`,
            label: item.label,
            current: activeTab === item.id,
          }))}
        >
          <Button
            variant="quiet"
            size="small"
            className="jn-compact-only"
            onClick={() => setSearchOpen(true)}
            aria-label={t.search.buttonLabel}
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </Button>
          <a
            href="#account"
            className="jn-button jn-button--secondary jn-button--small"
            aria-current={activeTab === 'account' ? 'page' : undefined}
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.nav.account}</span>
          </a>
        </AppBar>
      </div>

      {/* Main content */}
      <main id="main" tabIndex={-1} className="flex-1 mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 md:pb-12 lg:px-8">
        {bannerError && (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-4 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
          >
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="text-xs font-semibold underline shrink-0"
            >
              {t.common.close}
            </button>
          </div>
        )}

        {activeTab === 'today' && (
          <TodayView
            locale={locale}
            firstName={profile?.displayName?.split(' ')[0] ?? null}
            selectedDate={selectedDate}
            entries={dayEntries}
            habits={habits}
            highContrastSymbols={highContrastSymbols}
            loading={loadingDay}
            onSync={syncOutbox}
            onChangeDate={(nextDate) => {
              setSelectedDate(nextDate);
              const yr = Number(nextDate.slice(0, 4));
              if (yr !== selectedYear) setSelectedYear(yr);
            }}
            onAddEntry={handleAddEntry}
            onUpdateEntry={handleUpdateEntry}
            onMigrateEntryTomorrow={handleMigrateEntryTomorrow}
            onDeleteEntry={handleDeleteEntry}
            onSetHabitLog={handleSetHabitLog}
            onCreateStarterHabits={handleCreateStarterHabits}
            onOpenNewHabit={() => setEditingHabit(null)}
            onOpenHabitsTab={() => setActiveTab('habits')}
            onOpenSearch={() => setSearchOpen(true)}
            onNotify={(msg) => showToast(msg)}
          />
        )}

        {activeTab === 'habits' && (
          <HabitsView
            locale={locale}
            year={selectedYear}
            habits={habits}
            highContrastSymbols={highContrastSymbols}
            loading={loadingHabits}
            onChangeYear={setSelectedYear}
            onToggleHighContrast={handleToggleHighContrast}
            onOpenNewHabit={() => setEditingHabit(null)}
            onOpenEditHabit={(habit) => setEditingHabit(habit)}
            onCreateStarterHabits={handleCreateStarterHabits}
            onSetLog={handleSetHabitLog}
          />
        )}

        {activeTab === 'month' && (
          <MonthView
            locale={locale}
            monthKey={selectedMonth}
            monthEntries={monthEntries}
            openBacklog={openBacklog}
            futureMonths={futureMonths}
            loading={loadingMonth}
            onChangeMonth={setSelectedMonth}
            onOpenDate={(iso) => {
              setSelectedDate(iso);
              setActiveTab('today');
            }}
            onMigrateBulk={handleMigrateBulk}
            onScheduleTask={handleScheduleTask}
            onCancelTask={handleCancelTask}
            onAddMonthTask={handleAddMonthTask}
            onUpdateMonthTask={handleUpdateMonthTask}
            onDeleteMonthTask={handleDeleteMonthTask}
            onPlaceOnDay={handlePlaceOnDay}
          />
        )}

        {activeTab === 'bingo' && (
          <BingoView
            key={selectedYear}
            locale={locale}
            year={selectedYear}
            cells={bingoCells}
            loading={loadingBingo}
            onChangeYear={setSelectedYear}
            onSaveCell={handleSaveBingoCell}
            onSaveBulk={handleSaveBingoBulk}
            onFill={handleFillBingo}
            onClearYear={handleClearBingoYear}
            onNotify={(msg) => showToast(msg)}
          />
        )}

        {activeTab === 'collections' && (
          <CollectionsView
            locale={locale}
            collections={collections}
            loading={loadingCollections}
            onCreateCollection={handleCreateCollection}
            onDeleteCollection={handleDeleteCollection}
            onAddItem={handleAddCollectionItem}
            onToggleItem={handleToggleCollectionItem}
            onDeleteItem={handleDeleteCollectionItem}
            onSendItemToToday={handleSendItemToToday}
            onLoadStarters={handleLoadStarterCollections}
          />
        )}

        {activeTab === 'account' && profile && (
          <SettingsView
            profile={profile}
            locale={locale}
            theme={theme}
            highContrastSymbols={highContrastSymbols}
            onChangeLocale={handleChangeLocale}
            onChangeTheme={handleChangeTheme}
            onToggleHighContrast={handleToggleHighContrast}
            onExport={handleExport}
            onSignOut={async () => {
              if (outboxItems().length > 0) await syncOutbox();
              if (outboxItems().length > 0) setConfirmSignOut(true);
              else await signOut();
            }}
            onDeleteAccount={handleDeleteAccount}
            onOpenLegal={setLegalDoc}
          />
        )}
      </main>

      {/* Quiet desktop footer */}
      <footer className="hidden md:block border-t border-hairline bg-canvas">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-8 py-4 text-xs text-ink-muted">
          <span>© {new Date().getFullYear()} {t.brand}</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => handleChangeTheme(theme === 'dark' ? 'light' : 'dark')}
              className="hover:text-ink underline-offset-4 hover:underline"
            >
              {theme === 'dark' ? t.account.themeLight : t.account.themeDark}
            </button>
            <button
              type="button"
              onClick={() => handleChangeLocale(locale === 'de' ? 'en' : 'de')}
              className="font-mono hover:text-ink underline-offset-4 hover:underline"
            >
              {locale === 'de' ? 'EN' : 'DE'}
            </button>
            <span aria-hidden="true" className="text-hairline">
              |
            </span>
            <button
              type="button"
              onClick={() => setLegalDoc('imprint')}
              className="hover:text-ink underline-offset-4 hover:underline"
            >
              {t.auth.legalImprint}
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="hover:text-ink underline-offset-4 hover:underline"
            >
              {t.auth.legalPrivacy}
            </button>
          </div>
        </div>
      </footer>

      <BottomBar
        className="jn-compact-only no-print z-30"
        label={t.nav.label}
        items={navItems.map((item) => {
          const Icon = item.icon;
          return {
            href: `#${item.id}`,
            label: item.label,
            icon: <Icon className="h-5 w-5" />,
            current: activeTab === item.id,
          };
        })}
      />

      {/* Modals */}
      {editingHabit !== undefined && (
        <HabitEditorModal
          locale={locale}
          initial={editingHabit}
          onClose={() => setEditingHabit(undefined)}
          onSave={handleSaveHabit}
          onDelete={editingHabit ? handleDeleteHabit : undefined}
        />
      )}

      {searchOpen && (
        <SearchModal
          locale={locale}
          theme={theme}
          onClose={() => setSearchOpen(false)}
          onJumpToEntryDate={(iso) => {
            setSelectedDate(iso);
            const yr = Number(iso.slice(0, 4));
            if (yr !== selectedYear) setSelectedYear(yr);
            setActiveTab('today');
          }}
          onJumpToToday={() => {
            const today = formatDateISO(new Date());
            setSelectedDate(today);
            const yr = Number(today.slice(0, 4));
            if (yr !== selectedYear) setSelectedYear(yr);
            setActiveTab('today');
          }}
          onJumpToHabits={() => setActiveTab('habits')}
          onJumpToMonth={() => setActiveTab('month')}
          onJumpToBingoYear={(yr) => {
            setSelectedYear(yr);
            setActiveTab('bingo');
          }}
          onJumpToCollections={() => setActiveTab('collections')}
          onToggleTheme={() => handleChangeTheme(theme === 'dark' ? 'light' : 'dark')}
          onToggleLocale={() => handleChangeLocale(locale === 'de' ? 'en' : 'de')}
          onExport={(fmt) => void handleExport(fmt)}
        />
      )}

      <ConfirmDialog
        id="sign-out-unsent"
        open={confirmSignOut}
        title={t.account.signOutUnsentTitle}
        cancelLabel={t.common.cancel}
        confirmLabel={t.account.signOutAnyway}
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false);
          void signOut();
        }}
      >
        <p className="m-0 text-sm text-ink-muted">
          {t.account.signOutUnsentBody.replace('{n}', String(outboxCount))}
        </p>
      </ConfirmDialog>

      <ShortcutsDialog locale={locale} open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      {legalDoc && <LegalModal locale={locale} doc={legalDoc} onClose={() => setLegalDoc(null)} />}

      <Toast
        key={`toast-${toast?.id ?? 0}`}
        className="no-print"
        open={Boolean(toast && !toast.onAction)}
        message={toast?.text ?? ''}
        duration={2800}
        onExpire={() => setToast(null)}
      />
      <UndoToast
        key={`undo-${toast?.id ?? 0}`}
        className="no-print"
        open={Boolean(toast?.onAction)}
        message={toast?.text ?? ''}
        undoLabel={toast?.actionLabel}
        undoHint={t.common.undoHint}
        onUndo={() => {
          const action = toast?.onAction;
          setToast(null);
          action?.();
        }}
        onExpire={() => setToast(null)}
      />

      <OfflineIndicator locale={locale} pending={outboxCount} />
    </div>
  );
}
