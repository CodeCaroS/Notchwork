import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, ChevronLeft, ChevronRight, CornerDownLeft, Pencil, Trash2 } from 'lucide-react';
import type { EntryStatus, FutureMonthSummary, JournalEntry, Locale } from '../shared/types.ts';
import { formatDateISO, parseDateISO } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { useDotGrid } from '../hooks/useDotGrid.ts';
import { BulletSymbol } from './BulletSymbol.tsx';

interface MonthViewProps {
  locale: Locale;
  monthKey: string; // YYYY-MM
  monthEntries: JournalEntry[];
  openBacklog: JournalEntry[];
  futureMonths: FutureMonthSummary[];
  loading: boolean;
  onChangeMonth: (monthKey: string) => void;
  onOpenDate: (dateISO: string) => void;
  onMigrateBulk: (taskIds: number[], targetDate: string) => Promise<void>;
  onScheduleTask: (taskId: number, targetDate: string) => Promise<void>;
  onCancelTask: (taskId: number) => Promise<void>;
  onAddMonthTask: (monthKey: string, content: string) => Promise<boolean>;
  onUpdateMonthTask: (taskId: number, patch: { content?: string; status?: EntryStatus }) => Promise<boolean>;
  onDeleteMonthTask: (task: JournalEntry) => Promise<void>;
  onPlaceOnDay: (taskId: number, dateISO: string) => Promise<void>;
}

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function MonthView({
  locale,
  monthKey,
  monthEntries,
  openBacklog,
  futureMonths,
  loading,
  onChangeMonth,
  onOpenDate,
  onMigrateBulk,
  onScheduleTask,
  onCancelTask,
  onAddMonthTask,
  onUpdateMonthTask,
  onDeleteMonthTask,
  onPlaceOnDay,
}: MonthViewProps) {
  const t = getTranslations(locale);
  const [dotGrid] = useDotGrid();
  const todayISO = formatDateISO(new Date());
  const [busyIds, setBusyIds] = useState<number[]>([]);
  const [newMonthTask, setNewMonthTask] = useState('');
  const taskListRef = useRef<HTMLUListElement>(null);
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);

  const saveTask = async () => {
    const text = editing?.text.trim();
    if (!editing || !text) return;
    if (await onUpdateMonthTask(editing.id, { content: text })) closeEditor(editing.id);
  };
  // Only this line's editor: another one may be open by the time a save is done.
  const closeEditor = (id: number) => {
    flushSync(() => setEditing((current) => (current?.id === id ? null : current)));
    if (document.activeElement === document.body) document.getElementById(`month-edit-${id}`)?.focus();
  };
  const dateLocale = locale === 'en' ? 'en-GB' : 'de-DE';

  const [yearNum, monthNum] = monthKey.split('-').map(Number);
  const monthLabel = useMemo(() => {
    const dt = new Date(yearNum, monthNum - 1, 1);
    return dt.toLocaleDateString(locale === 'en' ? 'en-US' : 'de-DE', {
      month: 'long',
      year: 'numeric',
    });
  }, [yearNum, monthNum, locale]);

  const byDate = useMemo(() => {
    const map = new Map<string, JournalEntry[]>();
    for (const e of monthEntries) {
      if (e.monthOnly) continue; // future-log entries have no day yet
      const list = map.get(e.entryDate) ?? [];
      list.push(e);
      map.set(e.entryDate, list);
    }
    return map;
  }, [monthEntries]);

  const calendarCells = useMemo(() => {
    const first = new Date(yearNum, monthNum - 1, 1);
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
    const startOffset = (first.getDay() + 6) % 7; // Mon=0
    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ iso: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${monthKey}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, dayNum: d });
    }
    return cells;
  }, [yearNum, monthNum, monthKey]);

  // Open ones first; done ones stay to look back on.
  const monthTasks = [
    ...monthEntries.filter((e) => e.monthOnly && e.status === 'open'),
    ...monthEntries.filter((e) => e.monthOnly && e.status === 'done'),
  ];
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();

  const openMonthCount = monthEntries.filter(
    (e) => e.type === 'task' && e.status === 'open',
  ).length;
  const doneMonthCount = monthEntries.filter(
    (e) => e.type === 'task' && e.status === 'done',
  ).length;

  // The next six months, for scheduling a task into the future log.
  const scheduleTargets = useMemo(() => {
    const base = todayISO.slice(0, 7);
    return Array.from({ length: 6 }, (_, i) => {
      const key = shiftMonth(base, i + 1);
      const [y, m] = key.split('-').map(Number);
      return {
        key,
        label: new Date(y, m - 1, 1).toLocaleDateString(dateLocale, {
          month: 'long',
          year: 'numeric',
        }),
      };
    });
  }, [todayISO, dateLocale]);

  const decide = async (id: number, action: () => Promise<void>) => {
    setBusyIds((prev) => [...prev, id]);
    try {
      await action();
    } finally {
      setBusyIds((prev) => prev.filter((x) => x !== id));
    }
  };

  return (
    <div className="space-y-5 sm:space-y-8">
      <div className="flex flex-row items-end justify-between gap-3 border-b border-hairline pb-4 sm:gap-4 sm:pb-6">
        <div>
          <h1 className="nw-title m-0 text-ink">
            <span className="nw-marked">{monthLabel.replace(/\s+\d{4}$/, '')}</span>
            <span className="nw-title-date tabular-nums">{monthLabel.match(/\d{4}$/)?.[0]}</span>
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-muted tabular-nums">
            <span>
              <strong className="text-ink">{monthEntries.length}</strong> {t.month.entriesInMonth}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-ink">{openMonthCount}</strong> {t.month.openCount}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-ink">{doneMonthCount}</strong> {t.month.doneCount}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(monthKey, -1))}
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-hairline bg-surface text-ink hover:bg-surface-muted transition-colors"
            aria-label={t.month.previousMonth}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(todayISO.slice(0, 7))}
            className={`${monthKey === todayISO.slice(0, 7) ? 'hidden sm:inline-block' : ''} min-h-[42px] rounded-lg border border-hairline bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-surface-muted transition-colors whitespace-nowrap`}
          >
            {t.common.today}
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(monthKey, 1))}
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-hairline bg-surface text-ink hover:bg-surface-muted transition-colors"
            aria-label={t.month.nextMonth}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Monthly log, calendar page: one line per day, like the paper method. */}
        <section
          className="nw-page nw-page-month lg:col-span-7 rounded-xl"
          data-grid={dotGrid ? 'on' : 'off'}
          aria-label={t.month.calendarTitle}
        >
          <p className="nw-day-title font-bold text-ink">{t.month.calendarTitle}</p>
          {loading ? (
            <div className="mx-4 mb-4 h-64 rounded-lg bg-surface-muted animate-pulse" />
          ) : (
            <ol className="list-none m-0 p-0">
              {calendarCells
                .filter((cell): cell is { iso: string; dayNum: number } => cell.iso !== null)
                .map((cell) => {
                  const list = byDate.get(cell.iso) ?? [];
                  const highlights = list.filter((e) => e.type === 'event' || e.priority);
                  const shown = (highlights.length > 0 ? highlights : list).slice(0, 2);
                  const more = list.length - shown.length;
                  const isToday = cell.iso === todayISO;
                  const weekday = parseDateISO(cell.iso).toLocaleDateString(
                    locale === 'en' ? 'en-GB' : 'de-DE',
                    { weekday: 'short' },
                  );
                  const isWeekStart = parseDateISO(cell.iso).getDay() === 1;
                  return (
                    <li key={cell.iso}>
                      <button
                        type="button"
                        onClick={() => onOpenDate(cell.iso)}
                        aria-current={isToday ? 'date' : undefined}
                        className={`nw-day w-full text-left pr-3 hover:bg-surface-muted/50 transition-colors ${
                          isWeekStart ? 'nw-day-week' : ''
                        }`}
                      >
                        <span
                          className={`nw-day-num tabular-nums ${
                            isToday ? 'nw-today font-bold' : 'text-ink'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        <span className="nw-day-wd text-[0.8125rem] text-ink-muted">
                          {weekday}
                        </span>
                        <span className="nw-day-text min-w-0 flex-1 truncate text-[0.875rem]">
                          {shown.map((e, i) => (
                            <span
                              key={e.id}
                              className={e.status === 'done' ? 'text-ink-muted' : 'text-ink'}
                            >
                              {i > 0 && <span className="text-ink-muted"> · </span>}
                              <span className="font-mono text-ink-muted">
                                {e.priority ? '* ' : ''}
                                {e.type === 'event'
                                  ? '○ '
                                  : e.type === 'note'
                                    ? '– '
                                    : e.status === 'done'
                                      ? '× '
                                      : '• '}
                              </span>
                              {e.content}
                            </span>
                          ))}
                          {more > 0 && (
                            <span className="text-ink-muted font-mono text-xs"> +{more}</span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
            </ol>
          )}
        </section>

        {/* Monthly log, task page: migration. Every open task gets a deliberate
            decision, as in the paper method: carry it over, schedule it into a
            later month, or strike it because it is not worth it any more. */}
        <aside className="order-first lg:order-none lg:col-span-5 space-y-6">
          {openBacklog.length > 0 && (
            <section
              className="nw-page nw-page-month rounded-xl px-4 sm:px-5"
              data-grid={dotGrid ? 'on' : 'off'}
              aria-labelledby="migration-title"
            >
              <h2 id="migration-title" className="nw-line m-0 text-base font-bold text-ink">
                {t.month.migrationTitle}
                {openBacklog.length > 0 && (
                  <span className="ml-2 font-mono text-xs font-normal text-ink-muted tabular-nums">
                    {openBacklog.length}
                  </span>
                )}
              </h2>
              <p className="m-0 pb-3 text-sm text-ink-muted">
                {openBacklog.length === 0 ? t.month.openQueueEmpty : t.month.migrationHint}
              </p>

              {openBacklog.length > 0 && (
                <ul className="list-none m-0 p-0 pb-3">
                  {openBacklog.map((task) => {
                    const busy = busyIds.includes(task.id);
                    return (
                      <li
                        key={task.id}
                        className="border-t border-hairline py-2"
                        aria-busy={busy || undefined}
                      >
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-ink" aria-hidden="true">
                            {task.priority ? '* •' : '•'}
                          </span>
                          <p className="m-0 min-w-0 flex-1 break-words text-sm text-ink">
                            {task.content}
                          </p>
                          <span className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">
                            {parseDateISO(task.entryDate).toLocaleDateString(dateLocale, {
                              day: '2-digit',
                              month: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void decide(task.id, () => onMigrateBulk([task.id], todayISO))
                            }
                            className="nw-choice"
                          >
                            <span className="font-mono" aria-hidden="true">
                              &gt;
                            </span>{' '}
                            {t.month.migrateToday}
                          </button>
                          <label className="nw-choice cursor-pointer">
                            <span className="font-mono" aria-hidden="true">
                              &lt;
                            </span>
                            <span className="sr-only">
                              {t.month.scheduleLabel}: {task.content}
                            </span>
                            <select
                              disabled={busy}
                              value=""
                              onChange={(e) => {
                                const target = e.target.value;
                                if (target) {
                                  void decide(task.id, () =>
                                    onScheduleTask(task.id, `${target}-01`),
                                  );
                                }
                              }}
                              className="bg-transparent text-sm text-ink focus-visible:outline-none"
                            >
                              <option value="">{t.month.scheduleLabel}</option>
                              {scheduleTargets.map((m) => (
                                <option key={m.key} value={m.key}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void decide(task.id, () => onCancelTask(task.id))}
                            className="nw-choice text-ink-muted"
                          >
                            <span className="line-through">{t.month.strike}</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {/* Monthly task page: what belongs to this month without a day yet. */}
          <section
            className="nw-page nw-page-month rounded-xl px-4 sm:px-5"
            data-grid={dotGrid ? 'on' : 'off'}
            aria-labelledby="month-tasks-title"
          >
            <h2 id="month-tasks-title" className="nw-line m-0 text-base font-bold text-ink">
              {t.month.monthTasksTitle}
            </h2>
            <form
              className="nw-line gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                const text = newMonthTask.trim();
                if (!text) return;
                setNewMonthTask('');
                void onAddMonthTask(monthKey, text).then((saved) => {
                  // Give the text back instead of losing it.
                  if (!saved) setNewMonthTask((current) => current || text);
                });
              }}
            >
              <span className="nw-bullet text-ink" aria-hidden="true">
                •
              </span>
              <input
                type="text"
                value={newMonthTask}
                onChange={(e) => setNewMonthTask(e.target.value)}
                aria-label={t.month.monthTaskPlaceholder}
                placeholder={t.month.monthTaskPlaceholder}
                maxLength={2000}
                enterKeyHint="send"
                className="nw-text min-w-0 flex-1 min-h-[40px] bg-transparent border-0 border-b border-dashed border-hairline px-1 text-ink placeholder:text-ink-muted/70 focus-visible:outline-none focus-visible:border-accent"
              />
              <button
                type="submit"
                disabled={newMonthTask.trim().length === 0}
                aria-label={t.today.addButton}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink hover:bg-surface-muted disabled:opacity-30"
              >
                <CornerDownLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
            <ul
              ref={taskListRef}
              tabIndex={-1}
              aria-label={t.month.monthTasksTitle}
              className="list-none m-0 p-0 pb-3 outline-none"
            >
              {monthTasks.map((task) => (
                <li
                  key={task.id}
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-hairline py-2"
                >
                  {editing?.id === task.id ? (
                    <form
                      className="flex w-full items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void saveTask();
                      }}
                    >
                      <input
                        type="text"
                        autoFocus
                        value={editing.text}
                        maxLength={2000}
                        aria-label={t.common.edit}
                        onChange={(e) => setEditing({ id: task.id, text: e.target.value })}
                        onKeyDown={(e) => e.key === 'Escape' && closeEditor(task.id)}
                        className="min-h-[38px] min-w-0 flex-1 rounded-md border border-accent bg-canvas px-2.5 text-sm text-ink"
                      />
                      <button type="submit" className="nw-choice">
                        {t.common.save}
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={task.type !== 'task'}
                        title={t.today.cycleHint}
                        onClick={() => void onUpdateMonthTask(task.id, { status: task.status === 'done' ? 'open' : 'done' })}
                        className="inline-flex min-h-[36px] min-w-[32px] items-center justify-center rounded-md text-ink hover:bg-surface-muted"
                      >
                        {task.priority && '* '}
                        <BulletSymbol locale={locale} type={task.type} status={task.status} />
                      </button>
                      <p
                        className={`m-0 min-w-0 flex-1 basis-40 break-words text-sm ${task.status === 'done' ? 'text-ink-muted' : 'text-ink'}`}
                      >
                        {task.content}
                      </p>
                      <button
                        type="button"
                        id={`month-edit-${task.id}`}
                        onClick={() => setEditing({ id: task.id, text: task.content })}
                        aria-label={`${t.common.edit}: ${task.content}`}
                        className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          // The line and its buttons go away: keep the focus in the list.
                          void onDeleteMonthTask(task).then(() => {
                            if (document.activeElement === document.body) taskListRef.current?.focus();
                          });
                        }}
                        aria-label={`${t.common.delete}: ${task.content}`}
                        className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      {task.status === 'open' && (
                        <label className="nw-choice cursor-pointer max-sm:ml-10">
                          <span className="font-mono" aria-hidden="true">
                            &gt;
                          </span>
                          <span className="sr-only">
                            {t.month.placeOnDay}: {task.content}
                          </span>
                          <input
                            type="date"
                            min={`${monthKey}-01`}
                            max={`${monthKey}-${String(daysInMonth).padStart(2, '0')}`}
                            value=""
                            onChange={(e) => e.target.value && void onPlaceOnDay(task.id, e.target.value)}
                            className="w-[8.5rem] bg-transparent text-sm text-ink focus-visible:outline-none"
                          />
                        </label>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      {/* Future Log: next 6 months strip */}
      {futureMonths.length > 0 && (
        <section
          className="nw-page nw-page-month rounded-xl px-4 sm:px-5"
          data-grid={dotGrid ? 'on' : 'off'}
        >
          <h2 className="nw-line m-0 text-base font-bold text-ink">{t.future.heading}</h2>
          {/* Future log spread: six months in a 2 x 3 (phone) or 3 x 2 (desktop) grid of boxes. */}
          <div className="grid grid-cols-2 sm:grid-cols-3 border-l border-t border-hairline mb-2">
            {futureMonths.map((fm) => {
              const [fy, fmNum] = fm.monthKey.split('-').map(Number);
              const label = new Date(fy, fmNum - 1, 1).toLocaleDateString(
                locale === 'en' ? 'en-US' : 'de-DE',
                { month: 'short', year: 'numeric' },
              );
              const active = fm.monthKey === monthKey;
              return (
                <button
                  key={fm.monthKey}
                  type="button"
                  onClick={() => onChangeMonth(fm.monthKey)}
                  aria-current={active ? 'true' : undefined}
                  className={`min-h-[108px] border-r border-b border-hairline p-3 text-left align-top transition-colors ${
                    active ? 'bg-surface-muted/70' : 'hover:bg-surface-muted/50'
                  }`}
                >
                  <p
                    className={`text-sm font-bold text-ink ${active ? 'underline decoration-2 underline-offset-4' : ''}`}
                  >
                    {label}
                  </p>
                  <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
                    {fm.total} {t.future.entriesLabel}
                  </p>
                  {fm.items.length > 0 && (
                    <ul className="mt-1.5 list-none space-y-0.5 p-0 text-xs text-ink">
                      {fm.items.slice(0, 4).map((item) => (
                        <li key={item.id} className="truncate">
                          <span className="font-mono text-ink-muted">
                            {item.type === 'event'
                              ? `○ ${Number(item.entryDate.slice(8))}. `
                              : item.type === 'note'
                                ? '– '
                                : item.status === 'done'
                                  ? '× '
                                  : '• '}
                          </span>
                          {item.content}
                        </li>
                      ))}
                      {fm.items.length > 4 && (
                        <li className="font-mono text-ink-muted">+{fm.items.length - 4}</li>
                      )}
                    </ul>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
