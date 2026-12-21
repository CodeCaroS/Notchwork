import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Contrast, Pencil, Plus, Printer } from 'lucide-react';
import { addDaysISO, formatDateISO, parseDateISO, type HabitWithDetails, type Locale } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { YearGrid } from './YearGrid.tsx';

interface HabitsViewProps {
  locale: Locale;
  year: number;
  habits: HabitWithDetails[];
  highContrastSymbols: boolean;
  loading: boolean;
  onChangeYear: (year: number) => void;
  onToggleHighContrast: () => void;
  onOpenNewHabit: () => void;
  onOpenEditHabit: (habit: HabitWithDetails) => void;
  onCreateStarterHabits: () => Promise<void>;
  onSetLog: (
    habitId: number,
    dateISO: string,
    levelId: number | null,
    note?: string | null,
  ) => Promise<void>;
}

function isLightColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 165;
}

export function HabitsView({
  locale,
  year,
  habits,
  highContrastSymbols,
  loading,
  onChangeYear,
  onToggleHighContrast,
  onOpenNewHabit,
  onOpenEditHabit,
  onCreateStarterHabits,
  onSetLog,
}: HabitsViewProps) {
  const t = getTranslations(locale);
  const [showArchived, setShowArchived] = useState(false);
  // Phones start with the 7-day matrix: quick logging beats the year overview there.
  const [viewMode, setViewMode] = useState<'year' | 'week'>(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches ? 'week' : 'year',
  );

  const visibleHabits = useMemo(
    () => (showArchived ? habits : habits.filter((h) => !h.archived)),
    [habits, showArchived],
  );
  const hasArchived = habits.some((h) => h.archived);

  const lastSevenDays = useMemo(() => {
    const todayISO = formatDateISO(new Date());
    const days: Array<{ iso: string; weekday: string; dayNum: number; isToday: boolean }> = [];
    for (let i = -6; i <= 0; i++) {
      const iso = addDaysISO(todayISO, i);
      const dt = parseDateISO(iso);
      const wd = dt.toLocaleDateString(locale === 'en' ? 'en-US' : 'de-DE', {
        weekday: 'short',
      });
      days.push({ iso, weekday: wd.slice(0, 2), dayNum: dt.getDate(), isToday: i === 0 });
    }
    return days;
  }, [locale]);

  const cycleHabitLevel = (habit: HabitWithDetails, dateISO: string) => {
    if (habit.levels.length === 0) return;
    const current = habit.logs.find((l) => l.logDate === dateISO);
    const idx = habit.levels.findIndex((l) => l.id === current?.levelId);
    const nextLevelId = idx === -1 ? habit.levels[0].id : idx + 1 < habit.levels.length ? habit.levels[idx + 1].id : null;
    void onSetLog(habit.id, dateISO, nextLevelId, current?.note ?? null);
  };

  return (
    <div className="space-y-5 sm:space-y-8">
      {/* Header row */}
      <div className="flex flex-col gap-3 border-b border-hairline pb-4 sm:gap-4 sm:pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-ink">
            {t.habits.title}
          </h1>
          <p className="mt-1.5 hidden text-sm text-ink-muted max-w-[60ch] sm:block">
            {t.habits.subtitle}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-hairline bg-surface">
            <button
              type="button"
              onClick={() => onChangeYear(year - 1)}
              className="inline-flex min-h-[42px] min-w-[38px] items-center justify-center rounded-l-lg text-ink hover:bg-surface-muted transition-colors"
              aria-label={String(year - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-3 font-mono text-sm font-semibold text-ink tabular-nums">
              {year}
            </span>
            <button
              type="button"
              onClick={() => onChangeYear(year + 1)}
              className="inline-flex min-h-[42px] min-w-[38px] items-center justify-center rounded-r-lg text-ink hover:bg-surface-muted transition-colors"
              aria-label={String(year + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            title={t.common.print}
            aria-label={t.common.print}
            className="hidden sm:inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
          >
            <Printer className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenNewHabit}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.habits.newHabit}</span>
          </button>
        </div>
      </div>

      {/* View mode & accessibility strip */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-hairline bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('year')}
              className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'year'
                  ? 'bg-accent text-accent-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.habits.viewYear}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'week'
                  ? 'bg-accent text-accent-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.habits.viewWeek}
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleHighContrast}
            aria-pressed={highContrastSymbols}
            className={`hidden sm:inline-flex min-h-[38px] items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              highContrastSymbols
                ? 'border-ink bg-ink text-canvas'
                : 'border-hairline bg-surface text-ink hover:bg-surface-muted'
            }`}
          >
            <Contrast className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.habits.highContrastLabel}</span>
          </button>
        </div>

        {hasArchived && (
          <button
            type="button"
            onClick={() => setShowArchived((s) => !s)}
            className="text-xs font-semibold text-ink-muted hover:text-ink underline-offset-4 hover:underline"
          >
            {showArchived ? t.habits.hideArchived : t.habits.showArchived}
          </button>
        )}
      </div>

      {/* Main view: Empty / 7-day Matrix / Year Grids */}
      {loading ? (
        <div className="space-y-4">
          <div className="h-48 rounded-xl border border-hairline bg-surface animate-pulse" />
          <div className="h-48 rounded-xl border border-hairline bg-surface animate-pulse" />
        </div>
      ) : visibleHabits.length === 0 ? (
        <div className="dot-paper rounded-xl border border-hairline bg-surface px-6 py-14 text-center space-y-4">
          <h2 className="font-display text-2xl font-semibold text-ink">{t.habits.emptyTitle}</h2>
          <p className="mx-auto max-w-md text-sm text-ink-muted leading-relaxed">
            {t.habits.emptyText}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onOpenNewHabit}
              className="min-h-[44px] rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink hover:bg-accent-hover transition-colors"
            >
              {t.habits.newHabit}
            </button>
            <button
              type="button"
              onClick={() => void onCreateStarterHabits()}
              className="min-h-[44px] rounded-lg border border-hairline bg-surface px-5 py-2.5 text-sm font-semibold text-ink hover:bg-surface-muted transition-colors"
            >
              {t.today.createStarterHabits}
            </button>
          </div>
        </div>
      ) : viewMode === 'week' ? (
        <div className="rounded-xl border border-hairline bg-surface overflow-x-auto">
          <table className="w-full border-collapse text-left sm:min-w-[540px]">
            <thead>
              <tr className="border-b border-hairline text-xs text-ink-muted">
                <th className="px-2 py-3 font-semibold text-ink sm:px-4">
                  <span className="sr-only sm:not-sr-only">{t.habits.title}</span>
                </th>
                {lastSevenDays.map((d) => (
                  <th
                    key={d.iso}
                    className={`px-0.5 py-3 text-center font-mono tabular-nums sm:px-2 ${
                      d.isToday ? 'text-accent font-bold' : ''
                    }`}
                  >
                    <div>{d.weekday}</div>
                    <div>{d.dayNum}</div>
                  </th>
                ))}
                <th className="hidden px-3 py-3 text-right font-mono sm:table-cell">{t.habits.yearPercent}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {visibleHabits.map((habit) => {
                const levelMap = new Map(habit.levels.map((l) => [l.id, l]));
                const weekDone = lastSevenDays.filter((d) =>
                  habit.logs.some((l) => l.logDate === d.iso && l.levelId !== null && levelMap.has(l.levelId)),
                ).length;

                return (
                  <tr key={habit.id} className="hover:bg-surface-muted/40 transition-colors">
                    <td className="max-w-[5.5rem] px-1.5 py-3 sm:max-w-none sm:px-4">
                      <button
                        type="button"
                        onClick={() => onOpenEditHabit(habit)}
                        className="block max-w-full truncate text-sm font-semibold text-ink hover:text-accent text-left"
                      >
                        {habit.name}
                      </button>
                    </td>
                    {lastSevenDays.map((d) => {
                      const entry = habit.logs.find((l) => l.logDate === d.iso);
                      const lvl = entry?.levelId ? levelMap.get(entry.levelId) : undefined;
                      return (
                        <td key={d.iso} className="px-0.5 py-2 text-center sm:px-2">
                          <button
                            type="button"
                            onClick={() => cycleHabitLevel(habit, d.iso)}
                            title={`${d.iso}${lvl ? ` — ${lvl.symbol} ${lvl.label}` : ''}`}
                            aria-label={`${habit.name} ${d.iso}: ${lvl ? lvl.label : t.habits.clearValue}`}
                            style={
                              lvl && !highContrastSymbols
                                ? {
                                    backgroundColor: lvl.color,
                                    borderColor: lvl.color,
                                    color: isLightColor(lvl.color) ? '#1E1D1A' : '#FFFFFF',
                                  }
                                : undefined
                            }
                            className={`mx-auto inline-flex h-10 w-8 sm:w-10 items-center justify-center rounded-lg border text-sm font-bold transition-transform active:scale-95 ${
                              lvl
                                ? highContrastSymbols
                                  ? 'border-ink bg-ink text-canvas'
                                  : ''
                                : 'border-hairline bg-canvas text-ink-muted hover:border-ink-muted'
                            }`}
                          >
                            {lvl ? lvl.symbol : '·'}
                          </button>
                        </td>
                      );
                    })}
                    <td className="hidden px-3 py-3 text-right font-mono text-xs text-ink-muted tabular-nums sm:table-cell">
                      {weekDone}/7
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-6">
          {visibleHabits.map((habit) => (
            <article
              key={habit.id}
              className="rounded-xl border border-hairline bg-surface p-5 sm:p-6 space-y-5 break-inside-avoid"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h2 className="font-display text-xl font-semibold text-ink truncate">
                      {habit.name}
                    </h2>
                    {habit.archived && (
                      <span className="text-xs font-mono text-ink-muted">
                        · {t.habits.archivedTag}
                      </span>
                    )}
                  </div>
                  {habit.description && (
                    <p className="mt-1 text-sm text-ink-muted">{habit.description}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenEditHabit(habit)}
                  className="no-print inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.common.edit}</span>
                </button>
              </div>

              <YearGrid
                habit={habit}
                year={year}
                locale={locale}
                highContrastSymbols={highContrastSymbols}
                onSetLog={onSetLog}
              />

            </article>
          ))}
          {visibleHabits.length > 0 && (
            <p className="no-print text-xs text-ink-muted">{t.habits.tapCellHint}</p>
          )}
        </div>
      )}
    </div>
  );
}
