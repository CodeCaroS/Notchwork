import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CommandMenu } from '@codecaros/joinery-react';
import { authFetch } from '../lib/api.ts';
import type { Locale, SearchResults, ThemeMode } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';

interface SearchModalProps {
  locale: Locale;
  theme: ThemeMode;
  onClose: () => void;
  onJumpToEntryDate: (dateISO: string) => void;
  onJumpToToday: () => void;
  onJumpToHabits: () => void;
  onJumpToMonth: () => void;
  onJumpToBingoYear: (year: number) => void;
  onJumpToCollections: () => void;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
  onExport: (format: 'markdown' | 'json') => void;
}

interface Command {
  id: string;
  label: string;
  keywords?: string[];
  run: () => void;
}

const stripSoftHyphens = (text: string) => text.replace(/\u00AD/g, '');

/**
 * Search and quick actions in joinery's CommandMenu. The menu filters the
 * actions itself; what the user types is also sent to /api/search, and the
 * hits join the list as commands carrying the query as keyword, so the
 * menu keeps them.
 */
export function SearchModal({
  locale,
  theme,
  onClose,
  onJumpToEntryDate,
  onJumpToToday,
  onJumpToHabits,
  onJumpToMonth,
  onJumpToBingoYear,
  onJumpToCollections,
  onToggleTheme,
  onToggleLocale,
  onExport,
}: SearchModalProps) {
  const t = getTranslations(locale);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-US', { dateStyle: 'medium' }),
    [locale],
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      const res = await authFetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
      if (res.ok) setResults((await res.json()) as SearchResults);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  const commands = useMemo<Command[]>(() => {
    const actions: Command[] = [
      { id: 'go-today', label: t.nav.today, run: onJumpToToday },
      { id: 'go-habits', label: stripSoftHyphens(t.nav.habits), run: onJumpToHabits },
      { id: 'go-month', label: t.nav.month, run: onJumpToMonth },
      {
        id: 'go-bingo',
        label: t.bingo.title,
        run: () => onJumpToBingoYear(new Date().getFullYear()),
      },
      { id: 'go-collections', label: t.collections.title, run: onJumpToCollections },
      {
        id: 'toggle-theme',
        label: theme === 'dark' ? t.search.actionToggleThemeLight : t.search.actionToggleThemeDark,
        run: onToggleTheme,
      },
      { id: 'toggle-lang', label: t.search.actionSwitchLang, run: onToggleLocale },
      { id: 'export-md', label: t.search.actionExportMd, run: () => onExport('markdown') },
      { id: 'export-json', label: t.search.actionExportJson, run: () => onExport('json') },
      { id: 'print-view', label: t.search.actionPrint, run: () => window.print() },
    ];
    if (!results) return actions;

    const hit = [query.trim()];
    const found: Command[] = [
      ...results.entries.map((entry) => ({
        id: `entry-${entry.id}`,
        label: `${entry.content} · ${dateFormat.format(new Date(`${entry.entryDate}T12:00:00`))}`,
        keywords: hit,
        run: () => onJumpToEntryDate(entry.entryDate),
      })),
      ...results.habits.map((habit) => ({
        id: `habit-${habit.id}`,
        label: `${habit.name} · ${t.search.groupHabits}`,
        keywords: hit,
        run: onJumpToHabits,
      })),
      ...results.bingo.map((cell) => ({
        id: `bingo-${cell.year}-${cell.position}`,
        label: `${cell.title} · ${t.search.groupBingo} ${cell.year}`,
        keywords: hit,
        run: () => onJumpToBingoYear(cell.year),
      })),
      ...results.collections.map((item) => ({
        id: `collection-${item.id}`,
        label: `${item.content} · ${item.collectionTitle}`,
        keywords: hit,
        run: onJumpToCollections,
      })),
    ];
    return [...actions, ...found];
  }, [
    t,
    theme,
    results,
    query,
    dateFormat,
    onJumpToToday,
    onJumpToHabits,
    onJumpToMonth,
    onJumpToBingoYear,
    onJumpToCollections,
    onToggleTheme,
    onToggleLocale,
    onExport,
    onJumpToEntryDate,
  ]);

  return (
    <CommandMenu
      id="search"
      open
      commands={commands}
      label={t.search.buttonLabel}
      placeholder={t.search.placeholder}
      emptyText={t.search.empty}
      runLabel={t.search.run}
      onInput={(event: FormEvent<HTMLDialogElement>) => {
        const target = event.target as HTMLInputElement;
        if (target.matches('.jn-command__input')) setQuery(target.value);
      }}
      onRun={(id: string) => {
        commands.find((command) => command.id === id)?.run();
        onClose();
      }}
      onClose={onClose}
    />
  );
}
