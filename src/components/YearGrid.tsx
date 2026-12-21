import { useEffect, useMemo, useRef, useState } from 'react';
import type { HabitLevel, HabitWithDetails, Locale } from '../shared/types.ts';
import { addDaysISO, formatDateISO } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';

interface YearGridProps {
  habit: HabitWithDetails;
  year: number;
  locale: Locale;
  highContrastSymbols: boolean;
  onSetLog: (
    habitId: number,
    dateISO: string,
    levelId: number | null,
    note?: string | null,
  ) => Promise<void>;
}

const MONTH_LABELS_DE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONTH_LABELS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function isLightColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 165;
}

export function YearGrid({
  habit,
  year,
  locale,
  highContrastSymbols,
  onSetLog,
}: YearGridProps) {
  const t = getTranslations(locale);
  const todayISO = formatDateISO(new Date());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const monthLabels = locale === 'en' ? MONTH_LABELS_EN : MONTH_LABELS_DE;

  const levelMap = useMemo(() => {
    const m = new Map<number, HabitLevel>();
    for (const lvl of habit.levels) m.set(lvl.id, lvl);
    return m;
  }, [habit.levels]);

  const logEntryMap = useMemo(() => {
    const m = new Map<string, { levelId: number | null; note: string | null }>();
    for (const log of habit.logs) {
      m.set(log.logDate, { levelId: log.levelId, note: log.note });
    }
    return m;
  }, [habit.logs]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const { weeks, monthMarkers, totalDays } = useMemo(() => {
    const start = new Date(year, 0, 1);
    const end = new Date(year, 11, 31);
    const startDow = (start.getDay() + 6) % 7;
    const daysInYear = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;

    const gridStart = new Date(year, 0, 1 - startDow);
    const wks: Array<Array<{ iso: string; inYear: boolean; month: number; day: number }>> = [];
    const markers: Array<{ weekIndex: number; label: string }> = [];
    const seenMonths = new Set<number>();

    let cursor = new Date(gridStart);
    let wkIdx = 0;
    while (cursor <= end || wks.length === 0 || cursor.getDay() !== 1) {
      const col: Array<{ iso: string; inYear: boolean; month: number; day: number }> = [];
      for (let d = 0; d < 7; d++) {
        const iso = formatDateISO(cursor);
        const inYear = cursor.getFullYear() === year;
        const month = cursor.getMonth();
        const day = cursor.getDate();
        if (inYear && day === 1 && !seenMonths.has(month)) {
          seenMonths.add(month);
          markers.push({ weekIndex: wkIdx, label: monthLabels[month] });
        }
        col.push({ iso, inYear, month, day });
        cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
      }
      wks.push(col);
      wkIdx++;
      if (cursor > end && (cursor.getDay() + 6) % 7 === 0) break;
    }

    return { weeks: wks, monthMarkers: markers, totalDays: daysInYear };
  }, [year, monthLabels]);

  const stats = useMemo(() => {
    const activeDates: string[] = [];
    for (const [dateISO, entry] of logEntryMap.entries()) {
      if (dateISO.startsWith(`${year}-`) && entry.levelId !== null && levelMap.has(entry.levelId)) {
        activeDates.push(dateISO);
      }
    }
    activeDates.sort();

    let bestStreak = 0;
    let running = 0;
    let prevDate: string | null = null;
    for (const d of activeDates) {
      if (prevDate && addDaysISO(prevDate, 1) === d) {
        running++;
      } else {
        running = 1;
      }
      if (running > bestStreak) bestStreak = running;
      prevDate = d;
    }

    let streak = 0;
    let checkDate =
      logEntryMap.get(todayISO)?.levelId && levelMap.has(logEntryMap.get(todayISO)!.levelId!)
        ? todayISO
        : addDaysISO(todayISO, -1);
    while (
      logEntryMap.get(checkDate)?.levelId &&
      levelMap.has(logEntryMap.get(checkDate)!.levelId!)
    ) {
      streak++;
      checkDate = addDaysISO(checkDate, -1);
    }

    const percent = totalDays > 0 ? Math.round((activeDates.length / totalDays) * 100) : 0;
    return { loggedCount: activeDates.length, streak, bestStreak, percent };
  }, [logEntryMap, levelMap, year, todayISO, totalDays]);

  // On narrow screens the year does not fit: open the grid at the current month.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const now = new Date();
    if (now.getFullYear() !== year) return;
    const start = new Date(year, 0, 1);
    const week = Math.floor((now.getTime() - start.getTime()) / (7 * 86_400_000));
    el.scrollLeft = Math.max(0, week * 18 - el.clientWidth + 18 * 6);
  }, [year]);

  const handleCellClick = (iso: string) => {
    if (selectedDate === iso) {
      setSelectedDate(null);
      return;
    }
    setSelectedDate(iso);
    setNoteDraft(logEntryMap.get(iso)?.note ?? '');
  };

  const weekdayLetters = locale === 'en' ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['M', 'D', 'M', 'D', 'F', 'S', 'S'];
  const selectedEntry = selectedDate ? logEntryMap.get(selectedDate) : undefined;

  return (
    <div className="space-y-4">
      {/* Quiet tabular summary + level legend */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {habit.levels.map((lvl) => (
            <span key={lvl.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-[3px] text-[10px] font-bold leading-none border border-hairline"
                style={
                  highContrastSymbols
                    ? undefined
                    : {
                        backgroundColor: lvl.color,
                        borderColor: lvl.color,
                        color: isLightColor(lvl.color) ? '#1E1D1A' : '#FFFFFF',
                      }
                }
                aria-hidden="true"
              >
                {lvl.symbol}
              </span>
              <span className="text-ink">{lvl.label}</span>
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums whitespace-nowrap">
          <span>
            <strong className="text-ink">{stats.loggedCount}</strong> {t.habits.loggedDays}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-ink">{stats.streak}</strong> {t.habits.currentStreak}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-ink">{stats.bestStreak}</strong> {t.habits.bestStreak}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-ink">{stats.percent}%</strong> {t.habits.yearPercent}
          </span>
        </div>
      </div>

      {/* Scrollable Year Grid */}
      <div ref={scrollRef} className="overflow-x-auto pb-2">
        <div className="inline-block min-w-full">
          <div className="relative mb-1.5 ml-5 h-4" style={{ width: `${weeks.length * 18}px` }}>
            {monthMarkers.map((m) => (
              <span
                key={m.label}
                className="absolute top-0 text-[11px] font-mono text-ink-muted whitespace-nowrap"
                style={{ left: `${m.weekIndex * 18}px` }}
              >
                {m.label}
              </span>
            ))}
          </div>

          <div className="flex gap-1">
            <div className="flex flex-col gap-[2px] pr-1">
              {weekdayLetters.map((ltr, idx) => (
                <span
                  key={`${ltr}-${idx}`}
                  className="flex h-[16px] w-3 items-center justify-center text-[10px] font-mono text-ink-muted"
                  aria-hidden="true"
                >
                  {idx % 2 === 0 ? ltr : ''}
                </span>
              ))}
            </div>

            <div className="flex gap-[2px]">
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col gap-[2px]">
                  {week.map((day) => {
                    if (!day.inYear) {
                      return <div key={day.iso} className="h-[16px] w-[16px]" aria-hidden="true" />;
                    }
                    const entry = logEntryMap.get(day.iso);
                    const lvl = entry?.levelId ? levelMap.get(entry.levelId) : undefined;
                    const hasNote = Boolean(entry?.note?.trim());
                    const isToday = day.iso === todayISO;
                    const isSelected = day.iso === selectedDate;

                    const cellStyle =
                      lvl && !highContrastSymbols
                        ? {
                            backgroundColor: lvl.color,
                            borderColor: lvl.color,
                            color: isLightColor(lvl.color) ? '#1E1D1A' : '#FFFFFF',
                          }
                        : undefined;

                    const tooltipParts = [day.iso];
                    if (lvl) tooltipParts.push(`${lvl.symbol} ${lvl.label}`);
                    if (hasNote) tooltipParts.push(entry!.note!);

                    return (
                      <button
                        key={day.iso}
                        type="button"
                        onClick={() => handleCellClick(day.iso)}
                        title={tooltipParts.join(' — ')}
                        aria-label={`${habit.name} ${day.iso}: ${lvl ? lvl.label : t.habits.clearValue}${hasNote ? ` (${entry!.note})` : ''}`}
                        style={cellStyle}
                        className={`relative flex h-[16px] w-[16px] items-center justify-center rounded-[3px] text-[10px] leading-none font-bold transition-transform hover:scale-125 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
                          lvl
                            ? highContrastSymbols
                              ? 'border border-ink bg-surface text-ink'
                              : 'border'
                            : 'border border-hairline/70 bg-surface-muted/70 text-transparent hover:border-ink-muted'
                        } ${isToday ? 'ring-1 ring-ink ring-offset-1 ring-offset-surface' : ''} ${
                          isSelected ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface scale-125 z-10' : ''
                        }`}
                      >
                        {lvl ? lvl.symbol : '·'}
                        {hasNote && (
                          <span
                            className="absolute -right-[1px] -top-[1px] h-[5px] w-[5px] rounded-full bg-accent ring-1 ring-surface"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Inline day picker + daily habit note drawer */}
      {selectedDate && (
        <div className="no-print space-y-3 rounded-lg border border-hairline bg-surface-muted/60 px-4 py-3 animate-stamp">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-xs font-semibold text-ink tabular-nums">
              {selectedDate}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {habit.levels.map((lvl) => {
                const active = selectedEntry?.levelId === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => {
                      void onSetLog(
                        habit.id,
                        selectedDate,
                        active ? null : lvl.id,
                        noteDraft.trim() || null,
                      );
                    }}
                    style={
                      active && !highContrastSymbols
                        ? {
                            backgroundColor: lvl.color,
                            borderColor: lvl.color,
                            color: isLightColor(lvl.color) ? '#1E1D1A' : '#FFFFFF',
                          }
                        : undefined
                    }
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? highContrastSymbols
                          ? 'border-ink bg-ink text-canvas'
                          : ''
                        : 'border-hairline bg-surface text-ink hover:bg-surface-muted'
                    }`}
                  >
                    <span aria-hidden="true">{lvl.symbol}</span>
                    <span>{lvl.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  void onSetLog(habit.id, selectedDate, null, null);
                  setNoteDraft('');
                  setSelectedDate(null);
                }}
                className="inline-flex min-h-[36px] items-center rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors whitespace-nowrap shrink-0"
              >
                {t.habits.clearValue}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="text"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              maxLength={500}
              placeholder={t.habits.notePlaceholder}
              aria-label={t.habits.noteLabel}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void onSetLog(
                    habit.id,
                    selectedDate,
                    selectedEntry?.levelId ?? null,
                    noteDraft.trim() || null,
                  );
                }
              }}
              className="flex-1 min-h-[38px] rounded-lg border border-hairline bg-surface px-3 text-xs text-ink placeholder:text-ink-muted/70 focus-visible:outline-2 focus-visible:outline-accent"
            />
            <button
              type="button"
              onClick={() => {
                void onSetLog(
                  habit.id,
                  selectedDate,
                  selectedEntry?.levelId ?? null,
                  noteDraft.trim() || null,
                );
              }}
              className="min-h-[38px] rounded-lg border border-hairline bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0"
            >
              {t.habits.saveNote}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
