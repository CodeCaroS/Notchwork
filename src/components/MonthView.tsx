import { useMemo, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { FutureMonthSummary, JournalEntry, Locale } from '../shared/types.ts';
import { formatDateISO, parseDateISO } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { useDotGrid } from '../hooks/useDotGrid.ts';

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
}: MonthViewProps) {
  const t = getTranslations(locale);
  const [dotGrid] = useDotGrid();
  const todayISO = formatDateISO(new Date());
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([]);
  const [migrating, setMigrating] = useState(false);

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

  const openMonthCount = monthEntries.filter((e) => e.type === 'task' && e.status === 'open').length;
  const doneMonthCount = monthEntries.filter((e) => e.type === 'task' && e.status === 'done').length;

  const toggleTask = (id: number) => {
    setSelectedTaskIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSelectAll = () => {
    if (selectedTaskIds.length === openBacklog.length) {
      setSelectedTaskIds([]);
    } else {
      setSelectedTaskIds(openBacklog.map((task) => task.id));
    }
  };

  const handleMigrate = async () => {
    if (selectedTaskIds.length === 0) return;
    setMigrating(true);
    try {
      await onMigrateBulk(selectedTaskIds, todayISO);
      setSelectedTaskIds([]);
    } finally {
      setMigrating(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-hairline pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            {monthLabel}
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
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(todayISO.slice(0, 7))}
            className="min-h-[42px] rounded-lg border border-hairline bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-surface-muted transition-colors whitespace-nowrap"
          >
            {t.common.today}
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(monthKey, 1))}
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-hairline bg-surface text-ink hover:bg-surface-muted transition-colors"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Monthly log, calendar page: one line per day, like the paper method. */}
        <section
          className="nw-page nw-page-month lg:col-span-7 rounded-xl border border-hairline bg-surface"
          data-grid={dotGrid ? 'on' : 'off'}
          aria-label={t.month.calendarTitle}
        >
          <p className="nw-line px-3 sm:px-4 font-bold text-ink">{t.month.calendarTitle}</p>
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
                        className={`nw-day w-full text-left px-3 sm:px-4 hover:bg-surface-muted/50 transition-colors ${
                          isWeekStart ? 'nw-day-week' : ''
                        }`}
                      >
                        <span
                          className={`w-7 shrink-0 text-right font-mono tabular-nums ${
                            isToday ? 'nw-today font-bold' : 'text-ink'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        <span className="w-8 shrink-0 font-mono text-xs text-ink-muted">{weekday}</span>
                        <span className="min-w-0 flex-1 truncate text-sm">
                          {shown.map((e, i) => (
                            <span key={e.id} className={e.status === 'done' ? 'text-ink-muted' : 'text-ink'}>
                              {i > 0 && <span className="text-ink-muted"> · </span>}
                              <span className="font-mono text-ink-muted">
                                {e.priority ? '* ' : ''}
                                {e.type === 'event' ? '○ ' : e.type === 'note' ? '– ' : e.status === 'done' ? '× ' : '• '}
                              </span>
                              {e.content}
                            </span>
                          ))}
                          {more > 0 && <span className="text-ink-muted font-mono text-xs"> +{more}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
            </ol>
          )}
        </section>

        {/* Monthly log, task page: open tasks to migrate */}
        <aside className="lg:col-span-5 space-y-6">
          <div className="nw-page nw-page-month rounded-xl border border-hairline bg-surface px-5 space-y-4" data-grid={dotGrid ? 'on' : 'off'}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-ink">
                {t.month.openQueueTitle}
              </h2>
              {openBacklog.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="text-xs font-semibold text-ink-muted hover:text-ink underline-offset-4 hover:underline whitespace-nowrap"
                >
                  {t.month.selectAll}
                </button>
              )}
            </div>

            {openBacklog.length === 0 ? (
              <p className="text-sm text-ink-muted">{t.month.openQueueEmpty}</p>
            ) : (
              <>
                <ul className="divide-y divide-hairline max-h-64 overflow-y-auto">
                  {openBacklog.map((task) => {
                    const checked = selectedTaskIds.includes(task.id);
                    return (
                      <li key={task.id}>
                        <label className="flex items-start gap-3 py-2.5 cursor-pointer hover:bg-surface-muted/40 rounded px-1">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleTask(task.id)}
                            className="mt-1 h-4 w-4 rounded border-hairline accent-[var(--nw-accent)]"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-ink break-words">{task.content}</p>
                            <p className="text-xs font-mono text-ink-muted tabular-nums">
                              {task.entryDate}
                            </p>
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>

                <button
                  type="button"
                  disabled={selectedTaskIds.length === 0 || migrating}
                  onClick={() => void handleMigrate()}
                  className="w-full min-h-[42px] rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-50 transition-colors"
                >
                  {t.month.migrateSelected}{' '}
                  {selectedTaskIds.length > 0 ? `(${selectedTaskIds.length})` : ''}
                </button>
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Future Log: next 6 months strip */}
      {futureMonths.length > 0 && (
        <section
          className="nw-page nw-page-month rounded-xl border border-hairline bg-surface px-4 sm:px-5"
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
                  <p className={`text-sm font-bold text-ink ${active ? 'underline decoration-2 underline-offset-4' : ''}`}>{label}</p>
                  <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
                    {fm.total} {t.future.entriesLabel}
                  </p>
                  {fm.openTasks > 0 && (
                    <p className="font-mono text-[11px] text-ink tabular-nums">
                      • {fm.openTasks} {t.future.openLabel}
                    </p>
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
