import { useMemo, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { FutureMonthSummary, JournalEntry, Locale } from '../shared/types.ts';
import { formatDateISO, parseDateISO } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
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
  const todayISO = formatDateISO(new Date());
  const [selectedDay, setSelectedDay] = useState<string>(todayISO);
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

  const selectedDayEntries = byDate.get(selectedDay) ?? [];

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
        {/* Calendar grid */}
        <section className="lg:col-span-7 rounded-xl border border-hairline bg-surface p-4 sm:p-5 space-y-3">
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-mono text-ink-muted">
            {t.month.weekdays.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          {loading ? (
            <div className="h-64 rounded-lg bg-surface-muted animate-pulse" />
          ) : (
            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell.iso) {
                  return <div key={`empty-${idx}`} className="h-14 sm:h-16" />;
                }
                const list = byDate.get(cell.iso) ?? [];
                const openN = list.filter((e) => e.type === 'task' && e.status === 'open').length;
                const doneN = list.filter((e) => e.type === 'task' && e.status === 'done').length;
                const isSelected = cell.iso === selectedDay;
                const isToday = cell.iso === todayISO;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDay(cell.iso!)}
                    className={`flex h-14 sm:h-16 flex-col items-start justify-between rounded-lg border p-2 text-left transition-colors ${
                      isSelected
                        ? 'border-accent bg-accent/10'
                        : 'border-hairline bg-canvas hover:bg-surface-muted'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isToday ? 'font-bold text-accent' : 'text-ink'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {list.length > 0 && (
                      <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                        {openN > 0 ? `•${openN}` : ''}
                        {openN > 0 && doneN > 0 ? ' ' : ''}
                        {doneN > 0 ? `×${doneN}` : ''}
                        {openN === 0 && doneN === 0 ? `${list.length}` : ''}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right rail: Selected Day preview + Open task migration queue */}
        <aside className="lg:col-span-5 space-y-6">
          <div className="rounded-xl border border-hairline bg-surface p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-ink">
                {parseDateISO(selectedDay).toLocaleDateString(
                  locale === 'en' ? 'en-US' : 'de-DE',
                  { day: 'numeric', month: 'long' },
                )}
              </h2>
              <button
                type="button"
                onClick={() => onOpenDate(selectedDay)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline underline-offset-4 whitespace-nowrap"
              >
                <span>{t.month.jumpToDay}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {selectedDayEntries.length === 0 ? (
              <p className="text-sm text-ink-muted">{t.month.noDayEntries}</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {selectedDayEntries.map((entry) => (
                  <li key={entry.id} className="flex items-start gap-2.5 py-2 text-sm">
                    <BulletSymbol
                      type={entry.type}
                      status={entry.status}
                      className="w-4 shrink-0 pt-0.5 text-ink-muted"
                    />
                    <span
                      className={`min-w-0 break-words ${
                        entry.status === 'done'
                          ? 'line-through text-ink-muted'
                          : 'text-ink'
                      }`}
                    >
                      {entry.content}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-hairline bg-surface p-5 space-y-4">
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
        <section className="border-t border-hairline pt-6 space-y-3">
          <h2 className="font-display text-lg font-semibold text-ink">
            {t.future.heading}
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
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
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-accent bg-accent/10'
                      : 'border-hairline bg-surface hover:bg-surface-muted'
                  }`}
                >
                  <p className="text-sm font-semibold text-ink">{label}</p>
                  <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
                    {fm.total} {t.future.entriesLabel}
                  </p>
                  {fm.openTasks > 0 && (
                    <p className="font-mono text-[11px] text-accent tabular-nums">
                      {fm.openTasks} {t.future.openLabel}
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
