import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button } from '@codecaros/joinery-react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  CornerDownLeft,
  MoreHorizontal,
  Pencil,
  Search,
  Star,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import type {
  EntryStatus,
  EntryType,
  HabitWithDetails,
  JournalEntry,
  Locale,
} from '../shared/types.ts';
import { addDaysISO, formatDateISO, parseDateISO } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { BulletSymbol } from './BulletSymbol.tsx';
import { DRAFT_RESTORED, readDraft, writeDraft } from '../lib/localData.ts';
import type { FlushResult } from '../lib/outbox.ts';
import { parseRapidLog } from '../lib/rapidLog.ts';
import { useDotGrid } from '../hooks/useDotGrid.ts';
import { ReflectionCard } from './ReflectionCard.tsx';

interface TodayViewProps {
  locale: Locale;
  /** First name for the greeting, if the account has one. */
  firstName?: string | null;
  selectedDate: string;
  entries: JournalEntry[];
  habits: HabitWithDetails[];
  highContrastSymbols: boolean;
  loading: boolean;
  onChangeDate: (dateISO: string) => void;
  onAddEntry: (payload: {
    entryDate: string;
    type: EntryType;
    content: string;
    priority: boolean;
    status?: EntryStatus;
  }) => Promise<JournalEntry | null>;
  onUpdateEntry: (
    id: number,
    patch: { content?: string; status?: EntryStatus; priority?: boolean; entryDate?: string },
  ) => Promise<boolean>;
  onMigrateEntryTomorrow: (entry: JournalEntry) => Promise<void>;
  onDeleteEntry: (id: number) => Promise<void>;
  onSetHabitLog: (
    habitId: number,
    dateISO: string,
    levelId: number | null,
    note?: string | null,
  ) => Promise<void>;
  onCreateStarterHabits: () => Promise<void>;
  onOpenNewHabit: () => void;
  onOpenHabitsTab: () => void;
  onOpenSearch: () => void;
  onNotify: (msg: string) => void;
  onSync: () => Promise<FlushResult>;
}

function isLightColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 165;
}

export function TodayView({
  locale,
  firstName,
  selectedDate,
  entries,
  habits,
  highContrastSymbols,
  loading,
  onChangeDate,
  onAddEntry,
  onUpdateEntry,
  onMigrateEntryTomorrow,
  onDeleteEntry,
  onSetHabitLog,
  onCreateStarterHabits,
  onOpenNewHabit,
  onOpenHabitsTab,
  onOpenSearch,
  onNotify,
  onSync,
}: TodayViewProps) {
  const t = getTranslations(locale);
  const todayISO = formatDateISO(new Date());
  const [content, setContent] = useState(() => readDraft(selectedDate)?.content ?? '');
  const [type, setType] = useState<EntryType>(() => readDraft(selectedDate)?.type ?? 'task');
  const [priority, setPriority] = useState(() => readDraft(selectedDate)?.priority ?? false);
  const [pendingSaves, setPendingSaves] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // Saves run one after another, so entries keep the order they were typed in.
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');

  // Each day keeps its own unsent line, like each page of the journal. Turning
  // to another day, another section or reloading brings back that day's line.
  const [draftDate, setDraftDate] = useState(selectedDate);
  const selectedDateRef = useRef<string | null>(selectedDate);
  if (draftDate !== selectedDate) {
    const next = readDraft(selectedDate);
    setContent(next?.content ?? '');
    setType(next?.type ?? 'task');
    setPriority(next?.priority ?? false);
    setDraftDate(selectedDate);
  }
  useEffect(() => {
    writeDraft(draftDate, { content, type, priority });
  }, [draftDate, content, type, priority]);
  useEffect(() => {
    selectedDateRef.current = selectedDate;
    return () => {
      selectedDateRef.current = null; // no page open: failed text goes to the draft
    };
  }, [selectedDate]);

  useEffect(() => {
    const restore = () => {
      const draft = readDraft(selectedDate);
      if (!draft) return;
      setContent(draft.content);
      setType(draft.type);
      setPriority(draft.priority);
    };
    window.addEventListener(DRAFT_RESTORED, restore);
    return () => window.removeEventListener(DRAFT_RESTORED, restore);
  }, [selectedDate]);

  const activeHabits = useMemo(() => habits.filter((h) => !h.archived), [habits]);

  const weekStrip = useMemo(() => {
    const arr: Array<{ iso: string; weekday: string; dayNum: number }> = [];
    for (let i = -3; i <= 3; i++) {
      const iso = addDaysISO(selectedDate, i);
      const dt = parseDateISO(iso);
      const weekday = dt.toLocaleDateString(locale === 'en' ? 'en-US' : 'de-DE', {
        weekday: 'short',
      });
      arr.push({ iso, weekday: weekday.slice(0, 2), dayNum: dt.getDate() });
    }
    return arr;
  }, [selectedDate, locale]);

  // Title like a journal page: the weekday carries the pencil marker, the
  // date follows. The year only shows when it is not the current one.
  const headline = useMemo(() => {
    const dt = parseDateISO(selectedDate);
    const tag = locale === 'en' ? 'en-US' : 'de-DE';
    const sameYear = dt.getFullYear() === new Date().getFullYear();
    return {
      weekday: dt.toLocaleDateString(tag, { weekday: 'long' }),
      date: dt.toLocaleDateString(tag, {
        day: 'numeric',
        month: 'long',
        ...(sameYear ? {} : { year: 'numeric' }),
      }),
    };
  }, [selectedDate, locale]);

  // One warm line under the title: a greeting for today, the relative day otherwise.
  const greeting = useMemo(() => {
    const name = firstName ? `, ${firstName}` : '';
    if (selectedDate === todayISO) {
      const hour = new Date().getHours();
      const g = hour < 11 ? t.today.greetMorning : hour < 17 ? t.today.greetDay : t.today.greetEvening;
      return `${g}${name}`;
    }
    if (selectedDate === addDaysISO(todayISO, -1)) return t.today.lookBackYesterday;
    if (selectedDate === addDaysISO(todayISO, 1)) return t.today.lookAheadTomorrow;
    return selectedDate < todayISO ? t.today.lookBack : t.today.lookAhead;
  }, [firstName, selectedDate, todayISO, t]);

  const openTasks = entries.filter((e) => e.type === 'task' && e.status === 'open').length;
  const doneTasks = entries.filter((e) => e.type === 'task' && e.status === 'done').length;

  const loggedHabitsCount = useMemo(() => {
    return activeHabits.filter((h) =>
      h.logs.some((l) => l.logDate === selectedDate && l.levelId !== null),
    ).length;
  }, [activeHabits, selectedDate]);

  const handleInputChange = (val: string) => {
    setContent(val);
  };

  // What the current line would be saved as; drives the type and priority toggles.
  const preview = parseRapidLog(content, { type, priority });
  const [dotGrid] = useDotGrid();
  // Phones have no hover: tapping a line shows its tools.
  const [activeLineId, setActiveLineId] = useState<number | null>(null);
  const typeLabels: Record<EntryType, string> = {
    task: t.today.typeTask,
    event: t.today.typeEvent,
    note: t.today.typeNote,
  };
  const pageHeading = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  }).format(parseDateISO(selectedDate));
  const effectiveType = preview?.type ?? type;
  const effectivePriority = preview?.priority ?? priority;

  const handleCopyDayMarkdown = async () => {
    const lines: string[] = [`## ${selectedDate}`];
    for (const e of entries) {
      const star = e.priority ? '★ ' : '';
      if (e.type === 'event') {
        lines.push(`- ○ ${star}${e.content}`);
      } else if (e.type === 'note') {
        lines.push(`- – ${star}${e.content}`);
      } else {
        const box = e.status === 'done' ? 'x' : e.status === 'migrated' ? '>' : e.status === 'cancelled' ? '-' : ' ';
        lines.push(`- [${box}] ${star}${e.content}`);
      }
    }
    if (activeHabits.length > 0) {
      const hLines: string[] = [];
      for (const h of activeHabits) {
        const log = h.logs.find((l) => l.logDate === selectedDate);
        const lvl = log?.levelId ? h.levels.find((l) => l.id === log.levelId) : undefined;
        if (lvl) {
          hLines.push(`- ${h.name}: ${lvl.symbol} ${lvl.label}${log?.note ? ` (${log.note})` : ''}`);
        }
      }
      if (hLines.length > 0) {
        lines.push('', `### ${t.today.habitsHeading}`, ...hLines);
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify(t.common.copied);
    } catch {
      onNotify(t.common.errorGeneric);
    }
  };

  const totalUnits = openTasks + doneTasks + activeHabits.length;
  const doneUnits = doneTasks + loggedHabitsCount;
  const progressRatio = totalUnits > 0 ? Math.min(1, doneUnits / totalUnits) : 0;
  const ringCircumference = 2 * Math.PI * 16;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseRapidLog(content, { type, priority });
    if (!parsed) return;

    // Clear right away so the next entry can be typed while this one saves.
    const raw = content;
    setContent('');
    setType('task');
    setPriority(false);
    inputRef.current?.focus();

    setPendingSaves((n) => n + 1);
    const date = selectedDate;
    saveQueue.current = saveQueue.current.then(async () => {
      try {
        const created = await onAddEntry({
          entryDate: date,
          type: parsed.type,
          content: parsed.content,
          priority: parsed.priority,
          status: parsed.done ? 'done' : undefined,
        });
        if (!created) {
          // Give the text back to its own day instead of losing it.
          if (selectedDateRef.current === date) {
            setContent((current) => (current ? current : raw));
          } else if (!readDraft(date)?.content) {
            writeDraft(date, { content: raw, type: parsed.type, priority: parsed.priority });
            // Left the section and came back: that view is a new one.
            window.dispatchEvent(new Event(DRAFT_RESTORED));
          }
        }
      } finally {
        setPendingSaves((n) => n - 1);
      }
    });
  };

  const handleCycleStatus = (entry: JournalEntry) => {
    if (entry.type !== 'task') return;
    const next: EntryStatus = entry.status === 'done' ? 'open' : 'done';
    void onUpdateEntry(entry.id, { status: next });
  };

  const startEdit = (entry: JournalEntry) => {
    setEditingId(entry.id);
    setEditingText(entry.content);
  };

  const saveEdit = async (id: number) => {
    const trimmed = editingText.trim();
    // Keep the line open with its text when saving failed.
    if (trimmed && !(await onUpdateEntry(id, { content: trimmed }))) return;
    setEditingId(null);
    setEditingText('');
  };

  return (
    <div className="space-y-4 sm:space-y-8">
      {/* Date header & navigation */}
      <div className="flex flex-col gap-3 sm:gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="nw-title m-0 text-ink">
            <span className="nw-marked">{headline.weekday}</span>
            <span className="nw-title-date">{headline.date}</span>
          </h1>
          <p className="mt-1 text-sm text-ink-muted">{greeting}</p>
          <div className="mt-2 flex items-center gap-3 sm:mt-2.5 sm:gap-4">
            {totalUnits > 0 && (
              <svg
                width="38"
                height="38"
                viewBox="0 0 38 38"
                className="shrink-0 -rotate-90"
                aria-label={`${t.today.dailyProgressLabel}: ${doneUnits}/${totalUnits}`}
              >
                <circle
                  cx="19"
                  cy="19"
                  r="16"
                  fill="none"
                  stroke="var(--nw-hairline)"
                  strokeWidth="3"
                />
                <circle
                  cx="19"
                  cy="19"
                  r="16"
                  fill="none"
                  stroke="var(--nw-accent)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringCircumference * (1 - progressRatio)}
                  className="transition-[stroke-dashoffset] duration-300"
                />
              </svg>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted tabular-nums">
              <span>
                <strong className="text-ink">{openTasks}</strong> {t.today.openTasksCount}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-ink">{doneTasks}</strong> {t.today.doneTasksCount}
              </span>
              {activeHabits.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <a href="#habits-today" className="no-underline hover:underline">
                    <strong className="text-ink">
                      {loggedHabitsCount}/{activeHabits.length}
                    </strong>{' '}
                    {t.today.loggedTodayCount}
                  </a>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onChangeDate(addDaysISO(selectedDate, -1))}
            className="hidden sm:inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-hairline bg-surface text-ink hover:bg-surface-muted transition-colors"
            aria-label={t.common.yesterday}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onChangeDate(todayISO)}
            className={`min-h-[42px] rounded-lg border px-3.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              selectedDate === todayISO
                ? 'hidden sm:inline-block border-accent bg-accent text-accent-ink'
                : 'border-hairline bg-surface text-ink hover:bg-surface-muted'
            }`}
          >
            {t.common.today}
          </button>
          <button
            type="button"
            onClick={() => onChangeDate(addDaysISO(selectedDate, 1))}
            className="hidden sm:inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-hairline bg-surface text-ink hover:bg-surface-muted transition-colors"
            aria-label={t.common.tomorrow}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && onChangeDate(e.target.value)}
            aria-label={t.today.title}
            className="hidden sm:block min-h-[42px] rounded-lg border border-hairline bg-surface px-2.5 text-xs font-mono text-ink focus-visible:outline-2 focus-visible:outline-accent"
          />
          <button
            type="button"
            onClick={() => void handleCopyDayMarkdown()}
            title={t.common.copyMarkdown}
            aria-label={t.common.copyMarkdown}
            className="hidden sm:inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
          >
            <Copy className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenSearch}
            title={`${t.search.buttonLabel} (⌘K)`}
            aria-label={t.search.buttonLabel}
            className="hidden sm:inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Horizontal 7-day thumb strip for mobile */}
      <div className="grid grid-cols-7 gap-1 sm:hidden">
        {weekStrip.map((d) => {
          const active = d.iso === selectedDate;
          const isToday = d.iso === todayISO;
          return (
            <button
              key={d.iso}
              type="button"
              onClick={() => onChangeDate(d.iso)}
              aria-current={isToday ? 'date' : undefined}
              aria-pressed={active}
              className={`flex min-h-[54px] flex-col items-center justify-center rounded-lg text-xs transition-colors ${
                active ? 'bg-accent text-accent-ink font-semibold' : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
              }`}
            >
              <span className="text-[11px]">{d.weekday}</span>
              <span
                className={`tabular-nums text-base font-semibold ${isToday && !active ? 'nw-marked text-ink' : ''}`}
              >
                {d.dayNum}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main 2-column desktop split: Rapid Log + Habits Quick-Tap */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left: Bullet Journal Rapid Log (7 cols) */}
        <section className="lg:col-span-7 space-y-5">
          {/* The daily log as a notebook page: entries are lines on the dot grid,
              signifiers sit in their own column, and the next line is where you write. */}
          <div
            className="nw-page rounded-xl"
            data-grid={dotGrid ? 'on' : 'off'}
          >
            <div className="nw-line items-start justify-between pr-2">
              <p className="nw-text font-bold tabular-nums">{pageHeading}</p>
              <button
                type="button"
                onClick={() => void handleCopyDayMarkdown()}
                aria-label={t.common.copyMarkdown}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink sm:hidden"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>

            {loading ? (
              <div className="px-4 pb-6 space-y-3" aria-busy="true">
                <div className="h-6 w-2/3 rounded bg-surface-muted animate-pulse" />
                <div className="h-6 w-1/2 rounded bg-surface-muted animate-pulse" />
              </div>
            ) : (
              <ul ref={listRef} tabIndex={-1} className="list-none m-0 p-0 outline-none" aria-label={t.today.logLabel}>
                {entries.map((entry) => {
                  const isDone = entry.type === 'task' && entry.status === 'done';
                  const isMigrated =
                    entry.type === 'task' && (entry.status === 'migrated' || entry.status === 'scheduled');
                  const isCancelled = entry.type === 'task' && entry.status === 'cancelled';
                  const isEditing = editingId === entry.id;
                  // Negative ids: typed offline, not on the server yet.
                  const isPending = entry.id < 0;

                  return (
                    <li
                      key={entry.id}
                      className="group nw-line items-start pr-1 sm:pr-2 hover:bg-surface-muted/40 transition-colors"
                    >
                      <span
                        className="nw-signifier text-accent"
                        aria-label={entry.priority ? t.today.priorityToggle : undefined}
                      >
                        {entry.priority ? '*' : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCycleStatus(entry)}
                        disabled={entry.type !== 'task' || isPending}
                        title={entry.type === 'task' ? t.today.cycleHint : undefined}
                        className={`nw-bullet ${
                          entry.type === 'task' ? 'hover:bg-surface-muted cursor-pointer' : 'cursor-default'
                        } ${isMigrated || isCancelled ? 'text-ink-muted' : 'text-ink'}`}
                      >
                        <BulletSymbol locale={locale} type={entry.type} status={entry.status} />
                      </button>

                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <div className="flex items-center gap-2 py-1">
                            <input
                              type="text"
                              autoFocus
                              value={editingText}
                              aria-label={t.common.edit}
                              onChange={(e) => setEditingText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void saveEdit(entry.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className="flex-1 min-h-[38px] rounded-md border border-accent bg-canvas px-2.5 text-sm text-ink focus-visible:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void saveEdit(entry.id)}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md bg-accent text-accent-ink"
                              aria-label={t.common.save}
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md border border-hairline bg-surface text-ink-muted"
                              aria-label={t.common.cancel}
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <p
                            onClick={() => setActiveLineId((id) => (id === entry.id ? null : entry.id))}
                            className={`nw-text break-words cursor-text ${
                              isCancelled
                                ? 'line-through text-ink-muted'
                                : isMigrated
                                  ? 'text-ink-muted'
                                  : isDone
                                    ? 'text-ink-muted'
                                    : entry.type === 'note'
                                      ? 'text-ink-muted'
                                      : 'text-ink'
                            }`}
                          >
                            {entry.content}
                            {isPending && (
                              <span className="ml-2 align-middle font-mono text-[11px] text-ink-muted">
                                ({t.common.pendingSync})
                              </span>
                            )}
                          </p>
                        )}
                      </div>

                      {!isEditing && !isPending && (
                        <button
                          type="button"
                          onClick={() => setActiveLineId((id) => (id === entry.id ? null : entry.id))}
                          aria-expanded={activeLineId === entry.id}
                          aria-label={`${t.today.lineTools}: ${entry.content}`}
                          className="inline-flex min-h-[36px] min-w-[32px] shrink-0 items-center justify-center self-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink sm:hidden"
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}

                      {!isEditing && !isPending && (
                        <div
                          className={`items-center gap-0.5 shrink-0 self-center sm:flex sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity ${
                            activeLineId === entry.id ? 'flex' : 'hidden'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void onUpdateEntry(entry.id, { priority: !entry.priority })}
                            className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md hover:bg-surface-muted transition-colors ${
                              entry.priority ? 'text-accent' : 'text-ink-muted'
                            }`}
                            aria-label={t.today.priorityToggle}
                            aria-pressed={entry.priority}
                          >
                            <Star className={`h-3.5 w-3.5 ${entry.priority ? 'fill-current' : ''}`} />
                          </button>
                          {entry.type === 'task' && entry.status === 'open' && (
                            <button
                              type="button"
                              onClick={() => void onMigrateEntryTomorrow(entry)}
                              title={t.today.migrateTomorrow}
                              aria-label={t.today.migrateTomorrow}
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
                            >
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => startEdit(entry)}
                            aria-label={t.common.edit}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              // The line and its buttons go away: keep the focus in the list.
                              void onDeleteEntry(entry.id).then(() => {
                                if (document.activeElement === document.body) listRef.current?.focus();
                              });
                            }}
                            aria-label={t.common.delete}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-danger transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {/* The next empty line of the page: write here. */}
            <form onSubmit={handleSubmit} className="nw-line items-start pr-1 sm:pr-2">
              <button
                type="button"
                onClick={() => setPriority((p) => !p)}
                aria-pressed={effectivePriority}
                aria-label={t.today.priorityToggle}
                title={t.today.priorityToggle}
                className={`nw-signifier rounded hover:bg-surface-muted ${effectivePriority ? 'text-accent' : 'text-ink-muted/50'}`}
              >
                *
              </button>
              <button
                type="button"
                onClick={() =>
                  setType((current) => (current === 'task' ? 'event' : current === 'event' ? 'note' : 'task'))
                }
                aria-label={`${t.today.typeLabel}: ${typeLabels[effectiveType]}`}
                title={t.today.typeCycleHint}
                className="nw-bullet hover:bg-surface-muted text-ink"
              >
                <BulletSymbol locale={locale} type={effectiveType} status="open" />
              </button>
              <input
                id="nw-new-line"
                ref={inputRef}
                type="text"
                aria-label={t.today.quickAddPlaceholder}
                enterKeyHint="send"
                autoComplete="off"
                value={content}
                onChange={(e) => handleInputChange(e.target.value)}
                placeholder={t.today.newLinePlaceholder}
                maxLength={2000}
                className="nw-text nw-write min-w-0 flex-1"
              />
              <button
                type="submit"
                disabled={content.trim().length === 0}
                aria-busy={pendingSaves > 0 ? 'true' : undefined}
                aria-label={t.today.addButton}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink hover:bg-surface-muted disabled:opacity-30 transition-colors"
              >
                <CornerDownLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
          {/* Key: always visible on wide screens, folded away on phones. */}
          <details className="sm:hidden text-xs text-ink-muted">
            <summary className="min-h-[40px] flex items-center cursor-pointer font-semibold">{t.today.keyLabel}</summary>
            <p className="font-mono">{t.today.prefixHint}</p>
            <p className="font-mono leading-6">
              {t.today.legendTask} · {t.today.legendDone} · {t.today.legendMigrated} · {t.today.legendEvent} ·{' '}
              {t.today.legendNote} · {t.today.legendPriority}
            </p>
          </details>
          <p className="hidden sm:block text-[11px] font-mono text-ink-muted/85">{t.today.prefixHint}</p>

          {/* Quiet Bullet Key */}
          <div className="hidden sm:flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted font-mono">
            <span>{t.today.legendTask}</span>
            <span>{t.today.legendDone}</span>
            <span>{t.today.legendMigrated}</span>
            <span>{t.today.legendEvent}</span>
            <span>{t.today.legendNote}</span>
            <span>{t.today.legendPriority}</span>
          </div>

          <ReflectionCard date={selectedDate} locale={locale} onSync={onSync} />
        </section>

        {/* Right: Habit Quick-Tap (< 10 seconds!) (5 cols) */}
        <aside id="habits-today" className="lg:col-span-5 space-y-4 scroll-mt-20">
          <div className="flex items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-semibold text-ink">
                {t.today.habitsHeading}
              </h2>
              <p className="text-xs text-ink-muted">{t.today.habitsSpeedHint}</p>
            </div>
            <button
              type="button"
              onClick={onOpenHabitsTab}
              className="text-xs font-semibold text-accent hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              {t.nav.habits}
            </button>
          </div>

          {activeHabits.length === 0 ? (
            <div className="space-y-4 py-2">
              <p className="text-sm text-ink-muted">{t.today.habitsEmpty}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => void onCreateStarterHabits()}>
                  {t.today.createStarterHabits}
                </Button>
                <Button variant="secondary" onClick={onOpenNewHabit}>
                  {t.today.createHabit}
                </Button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-hairline border-y border-hairline">
              {activeHabits.map((habit) => {
                const todayLog = habit.logs.find((l) => l.logDate === selectedDate);
                const selectedLevelId = todayLog?.levelId ?? null;

                return (
                  <div key={habit.id} className="p-4 space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-ink truncate">
                        {habit.name}
                      </span>
                      {selectedLevelId !== null && (
                        <button
                          type="button"
                          onClick={() => void onSetHabitLog(habit.id, selectedDate, null)}
                          className="text-xs text-ink-muted hover:text-ink underline-offset-4 hover:underline whitespace-nowrap shrink-0"
                        >
                          {t.today.clearDay}
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {habit.levels.map((lvl) => {
                        const active = selectedLevelId === lvl.id;
                        return (
                          <button
                            key={lvl.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              void onSetHabitLog(habit.id, selectedDate, active ? null : lvl.id)
                            }
                            style={
                              active && !highContrastSymbols
                                ? {
                                    backgroundColor: lvl.color,
                                    borderColor: lvl.color,
                                    color: isLightColor(lvl.color) ? '#1E1D1A' : '#FFFFFF',
                                  }
                                : undefined
                            }
                            className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-all active:scale-[0.97] whitespace-nowrap shrink-0 ${
                              active
                                ? highContrastSymbols
                                  ? 'border-ink bg-ink text-canvas'
                                  : ''
                                : 'border-hairline bg-canvas text-ink hover:bg-surface-muted'
                            }`}
                          >
                            <span
                              className="inline-flex h-4 w-4 items-center justify-center text-xs font-bold leading-none"
                              style={
                                !active && !highContrastSymbols
                                  ? { color: lvl.color }
                                  : undefined
                              }
                              aria-hidden="true"
                            >
                              {lvl.symbol}
                            </span>
                            <span>{lvl.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
