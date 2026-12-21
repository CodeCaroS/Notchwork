import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, CheckSquare, Grid3X3, LayoutGrid, ListTodo, Search, Settings } from 'lucide-react';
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
  clearOutbox,
  enqueue,
  flushOutbox,
  isNetworkError,
  onOutboxChange,
  outboxItems,
} from './lib/outbox.ts';

const API_CACHE = 'notchwork-api';

/** Entries typed offline, shown in the day's log until the server has them. */
function pendingEntriesFor(dateISO: string): JournalEntry[] {
  return outboxItems()
    .filter((item) => item.method === 'POST' && item.url === '/api/entries')
    .map((item) => {
      const body = JSON.parse(item.body) as {
        entryDate: string;
        type: EntryType;
        content: string;
        priority?: boolean;
      };
      return {
        id: item.localId,
        entryDate: body.entryDate,
        type: body.type,
        status: 'open' as EntryStatus,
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

/** Forget everything this browser kept for the signed-in person. */
async function forgetLocalData() {
  clearOutbox();
  try {
    await caches.delete(API_CACHE);
  } catch {
    // No Cache Storage (old browser or private mode): nothing to delete.
  }
}

type ActiveTab = 'today' | 'habits' | 'month' | 'bingo' | 'collections' | 'account';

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

export default function App() {
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const sessionUser = session?.user ?? null;
  const authReady = !sessionPending;

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [locale, setLocale] = useState<Locale>(readStoredLocale);
  const [theme, setTheme] = useState<ThemeMode>(readStoredTheme);
  const [highContrastSymbols, setHighContrastSymbols] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('today');
  const [selectedDate, setSelectedDate] = useState<string>(() => formatDateISO(new Date()));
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
    text: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [editingHabit, setEditingHabit] = useState<HabitWithDetails | null | undefined>(undefined);
  const [searchOpen, setSearchOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);

  const t = getTranslations(locale);

  const showToast = useCallback(
    (msg: string, action?: { label: string; onClick: () => void }) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({
        text: msg,
        actionLabel: action?.label,
        onAction: action?.onClick,
      });
      toastTimerRef.current = window.setTimeout(
        () => {
          setToast(null);
          toastTimerRef.current = null;
        },
        action ? 4500 : 2800,
      );
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Keyboard: Cmd/Ctrl+K search, plus a few single keys for rapid logging
  // (never while typing in a field). ? lists them.
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  useEffect(() => {
    if (!sessionUser) return;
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
        setActiveTab('today');
        requestAnimationFrame(() => document.getElementById('nw-new-line')?.focus());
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
  }, [sessionUser]);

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

  // Clear all journal state when the session ends
  useEffect(() => {
    if (sessionPending) return;
    {
      if (!sessionUser) {
        void forgetLocalData();
        setProfile(null);
        setDayEntries([]);
        setMonthEntries([]);
        setOpenBacklog([]);
        setFutureMonths([]);
        setHabits([]);
        setBingoCells([]);
        setCollections([]);
      }
    }
  }, [sessionPending, sessionUser]);

  // Send writes from the offline outbox when the connection comes back.
  const [outboxCount, setOutboxCount] = useState(() => outboxItems().length);
  useEffect(() => onOutboxChange(() => setOutboxCount(outboxItems().length)), []);

  const loadProfile = useCallback(async () => {
    try {
      const res = await authFetch('/api/me');
      if (!res.ok) throw new Error('Failed to load profile');
      const data = (await res.json()) as { user: UserProfile };
      setProfile(data.user);
      setLocale(data.user.locale);
      setTheme(data.user.theme);
      setHighContrastSymbols(data.user.highContrastSymbols);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  }, [t.common.errorGeneric]);

  const loadDayEntries = useCallback(
    async (dateISO: string) => {
      setLoadingDay(true);
      try {
        const res = await authFetch(`/api/entries?date=${encodeURIComponent(dateISO)}`);
        if (!res.ok) throw new Error('Failed to fetch entries');
        const data = (await res.json()) as { entries: JournalEntry[] };
        setDayEntries([...data.entries, ...pendingEntriesFor(dateISO)]);
      } catch (err) {
        console.error(err);
        if (isNetworkError(err)) {
          setDayEntries(pendingEntriesFor(dateISO));
        } else {
          setBannerError(t.common.errorGeneric);
        }
      } finally {
        setLoadingDay(false);
      }
    },
    [t.common.errorGeneric],
  );

  const loadHabits = useCallback(
    async (year: number) => {
      setLoadingHabits(true);
      try {
        const res = await authFetch(`/api/habits?year=${year}`);
        if (!res.ok) throw new Error('Failed to fetch habits');
        const data = (await res.json()) as { habits: HabitWithDetails[] };
        setHabits(data.habits);
      } catch (err) {
        console.error(err);
        setBannerError(t.common.errorGeneric);
      } finally {
        setLoadingHabits(false);
      }
    },
    [t.common.errorGeneric],
  );

  const loadMonthData = useCallback(
    async (monthKey: string) => {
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
        setMonthEntries(mData.entries);
        setOpenBacklog(oData.entries);
        setFutureMonths(fData.months);
      } catch (err) {
        console.error(err);
        setBannerError(t.common.errorGeneric);
      } finally {
        setLoadingMonth(false);
      }
    },
    [t.common.errorGeneric],
  );

  const loadBingo = useCallback(
    async (year: number) => {
      setLoadingBingo(true);
      try {
        const res = await authFetch(`/api/bingo?year=${year}`);
        if (!res.ok) throw new Error('Failed to fetch bingo');
        const data = (await res.json()) as { cells: BingoCell[] };
        setBingoCells(data.cells);
      } catch (err) {
        console.error(err);
        setBannerError(t.common.errorGeneric);
      } finally {
        setLoadingBingo(false);
      }
    },
    [t.common.errorGeneric],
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
      setBannerError(t.common.errorGeneric);
    } finally {
      setLoadingCollections(false);
    }
  }, [t.common.errorGeneric]);

  useEffect(() => {
    if (!sessionUser) return;
    setBannerError(null);
    void loadProfile();
  }, [sessionUser, loadProfile]);

  useEffect(() => {
    if (!sessionUser) return;
    void loadDayEntries(selectedDate);
  }, [sessionUser, selectedDate, loadDayEntries]);

  useEffect(() => {
    if (!sessionUser) return;
    void loadHabits(selectedYear);
  }, [sessionUser, selectedYear, loadHabits]);

  useEffect(() => {
    if (!sessionUser || activeTab !== 'month') return;
    void loadMonthData(selectedMonth);
  }, [sessionUser, activeTab, selectedMonth, loadMonthData]);

  useEffect(() => {
    if (!sessionUser || activeTab !== 'bingo') return;
    void loadBingo(selectedYear);
  }, [sessionUser, activeTab, selectedYear, loadBingo]);

  useEffect(() => {
    if (!sessionUser || activeTab !== 'collections') return;
    void loadCollections();
  }, [sessionUser, activeTab, loadCollections]);

  // Preference mutations
  const persistPreferences = async (patch: {
    locale?: Locale;
    theme?: ThemeMode;
    highContrastSymbols?: boolean;
  }) => {
    if (!sessionUser) return;
    try {
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = (await res.json()) as { user: UserProfile };
        setProfile(data.user);
      }
    } catch (err) {
      console.error(err);
    }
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
  reloadAfterSync.current = () => Promise.all([loadDayEntries(selectedDate), loadHabits(selectedYear)]);
  useEffect(() => {
    if (!sessionUser) return;
    const flush = async () => {
      if (outboxItems().length === 0) return;
      const sent = await flushOutbox();
      if (sent > 0) {
        await reloadAfterSync.current();
        showToast(t.common.synced);
      }
    };
    void flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [sessionUser, showToast, t.common.synced]);

  const handleAddEntry = async (payload: {
    entryDate: string;
    type: EntryType;
    content: string;
    priority: boolean;
  }): Promise<JournalEntry | null> => {
    try {
      const res = await authFetch('/api/entries', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('Create failed');
      const data = (await res.json()) as { entry: JournalEntry };
      if (payload.entryDate === selectedDate) {
        setDayEntries((prev) => [...prev, data.entry]);
      }
      return data.entry;
    } catch (err) {
      if (isNetworkError(err)) {
        // Offline: keep the entry in the outbox and show it right away.
        const localId = -Date.now();
        enqueue({ localId, url: '/api/entries', method: 'POST', body: JSON.stringify(payload) });
        const pending = pendingEntriesFor(payload.entryDate).find((e) => e.id === localId) ?? null;
        if (pending && payload.entryDate === selectedDate) {
          setDayEntries((prev) => [...prev, pending]);
        }
        showToast(t.common.savedOffline);
        return pending;
      }
      console.error(err);
      setBannerError(t.common.errorGeneric);
      return null;
    }
  };

  const handleUpdateEntry = async (
    id: number,
    patch: { content?: string; status?: EntryStatus; priority?: boolean; entryDate?: string },
  ) => {
    try {
      const res = await authFetch(`/api/entries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Update failed');
      const data = (await res.json()) as { entry: JournalEntry };
      setDayEntries((prev) => prev.map((e) => (e.id === id ? data.entry : e)));
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handleMigrateEntryTomorrow = async (entry: JournalEntry) => {
    const tomorrow = addDaysISO(entry.entryDate, 1);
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
      setDayEntries((prev) => prev.filter((e) => e.id !== id));
      if (deleted) {
        showToast(t.today.deletedToast, {
          label: t.common.undo,
          onClick: () => {
            void (async () => {
              const recreated = await handleAddEntry({
                entryDate: deleted.entryDate,
                type: deleted.type,
                content: deleted.content,
                priority: deleted.priority,
              });
              if (recreated && deleted.status !== 'open') {
                await handleUpdateEntry(recreated.id, { status: deleted.status });
              }
            })();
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

  const handleAddMonthTask = async (monthKey: string, content: string) => {
    try {
      const res = await authFetch('/api/entries', {
        method: 'POST',
        body: JSON.stringify({ entryDate: `${monthKey}-01`, type: 'task', content, monthOnly: true }),
      });
      if (!res.ok) throw new Error('Create failed');
      await loadMonthData(selectedMonth);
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
    const previousHabits = habits;
    const targetHabit = habits.find((h) => h.id === habitId);
    const existingLog = targetHabit?.logs.find((l) => l.logDate === dateISO);
    const resolvedNote = note !== undefined ? note : (existingLog?.note ?? null);

    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== habitId) return h;
        const filtered = h.logs.filter((l) => l.logDate !== dateISO);
        if (levelId === null) {
          return { ...h, logs: filtered };
        }
        return {
          ...h,
          logs: [
            ...filtered,
            {
              id: existingLog?.id ?? -Date.now(),
              habitId,
              logDate: dateISO,
              levelId,
              note: resolvedNote,
            },
          ],
        };
      }),
    );

    try {
      const payload: {
        habitId: number;
        logDate: string;
        levelId: number | null;
        note?: string | null;
      } = { habitId, logDate: dateISO, levelId };
      if (note !== undefined || existingLog?.note != null) {
        payload.note = resolvedNote;
      }
      const res = await authFetch('/api/habit-logs', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('Log update failed');
      showToast(t.common.saved);
    } catch (err) {
      if (isNetworkError(err)) {
        // Offline: the tap stays on screen and goes out once the connection is back.
        enqueue({
          localId: -Date.now(),
          key: `habit:${habitId}:${dateISO}`,
          url: '/api/habit-logs',
          method: 'PUT',
          body: JSON.stringify({ habitId, logDate: dateISO, levelId, note: resolvedNote }),
        });
        showToast(t.common.savedOffline);
        return;
      }
      console.error(err);
      setHabits(previousHabits);
      setBannerError(t.common.errorGeneric);
    }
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
    await loadHabits(selectedYear);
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
      await loadHabits(selectedYear);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  // Bingo mutations
  const handleSaveBingoCell = async (cell: BingoCell) => {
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
    } catch (err) {
      console.error(err);
      setBingoCells(prev);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handleSaveBingoBulk = async (year: number, nextCells: BingoCell[]) => {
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
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
    }
  };

  const handleLoadStarterBingo = async (year: number) => {
    try {
      const res = await authFetch('/api/bingo/starter', {
        method: 'POST',
        body: JSON.stringify({ year, locale }),
      });
      if (!res.ok) throw new Error('Starter bingo failed');
      const data = (await res.json()) as { cells: BingoCell[] };
      setBingoCells(data.cells);
      showToast(t.common.saved);
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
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
  const handleCreateCollection = async (title: string, description: string | null) => {
    try {
      const res = await authFetch('/api/collections', {
        method: 'POST',
        body: JSON.stringify({ title, description }),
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

  const handleAddCollectionItem = async (collectionId: number, content: string) => {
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
    } catch (err) {
      console.error(err);
      setBannerError(t.common.errorGeneric);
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
    await handleAddEntry({ entryDate: today, type: 'task', content, priority: false });
    showToast(t.collections.sentToToday);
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

  // Delete account permanently
  const handleDeleteAccount = async () => {
    try {
      const res = await authFetch('/api/account', { method: 'DELETE' });
      if (!res.ok) throw new Error('Account deletion failed');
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

  if (!sessionUser) {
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
      {/* Clean 3-zone top bar */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 sm:h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setActiveTab('today')}
            className="font-display text-xl font-semibold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            {t.brand}
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  activeTab === item.id
                    ? 'border-accent text-ink font-semibold'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={t.search.buttonLabel}
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink sm:hidden"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'account'
                  ? 'bg-accent text-accent-ink'
                  : 'border border-hairline bg-surface text-ink hover:bg-surface-muted'
              }`}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.nav.account}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 md:pb-12 lg:px-8">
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
            selectedDate={selectedDate}
            entries={dayEntries}
            habits={habits}
            highContrastSymbols={highContrastSymbols}
            loading={loadingDay}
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
            onPlaceOnDay={handlePlaceOnDay}
          />
        )}

        {activeTab === 'bingo' && (
          <BingoView
            locale={locale}
            year={selectedYear}
            cells={bingoCells}
            loading={loadingBingo}
            onChangeYear={setSelectedYear}
            onSaveCell={handleSaveBingoCell}
            onSaveBulk={handleSaveBingoBulk}
            onLoadStarters={handleLoadStarterBingo}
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
              await forgetLocalData();
              await logOut();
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

      {/* Mobile bottom thumb-zone tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-hairline bg-canvas/95 backdrop-blur-md md:hidden pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid h-[60px] grid-cols-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
                  active ? 'text-accent font-semibold' : 'text-ink-muted'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="truncate max-w-[66px]">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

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

      <ShortcutsDialog locale={locale} open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      {legalDoc && <LegalModal locale={locale} doc={legalDoc} onClose={() => setLegalDoc(null)} />}

      {toast && (
        <div
          role="status"
          className="no-print animate-stamp fixed bottom-20 right-4 z-50 md:bottom-6 inline-flex items-center gap-3 rounded-lg border border-hairline bg-ink px-4 py-2.5 text-xs font-semibold text-canvas shadow-lg"
        >
          <span>{toast.text}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const action = toast.onAction;
                if (toastTimerRef.current !== null) {
                  window.clearTimeout(toastTimerRef.current);
                  toastTimerRef.current = null;
                }
                setToast(null);
                action?.();
              }}
              className="rounded border border-canvas/30 px-2 py-0.5 text-[11px] font-semibold text-canvas hover:bg-canvas/15 transition-colors whitespace-nowrap"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

      <OfflineIndicator locale={locale} pending={outboxCount} />
    </div>
  );
}
