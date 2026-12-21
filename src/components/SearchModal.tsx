import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckSquare,
  Download,
  Globe,
  Grid3X3,
  LayoutGrid,
  ListTodo,
  Moon,
  Printer,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/api.ts';
import type { Locale, SearchResults, ThemeMode } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { BulletSymbol } from './BulletSymbol.tsx';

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

interface CommandItem {
  id: string;
  label: string;
  meta?: string;
  icon: typeof Search;
  run: () => void;
}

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
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const quickActions = useMemo<CommandItem[]>(() => {
    const all: CommandItem[] = [
      {
        id: 'go-today',
        label: t.nav.today,
        icon: CheckSquare,
        run: () => onJumpToToday(),
      },
      {
        id: 'go-habits',
        label: t.nav.habits,
        icon: Grid3X3,
        run: () => onJumpToHabits(),
      },
      {
        id: 'go-month',
        label: t.nav.month,
        icon: CalendarDays,
        run: () => onJumpToMonth(),
      },
      {
        id: 'go-bingo',
        label: t.bingo.title,
        icon: LayoutGrid,
        run: () => onJumpToBingoYear(new Date().getFullYear()),
      },
      {
        id: 'go-collections',
        label: t.collections.title,
        icon: ListTodo,
        run: () => onJumpToCollections(),
      },
      {
        id: 'toggle-theme',
        label: theme === 'dark' ? t.search.actionToggleThemeLight : t.search.actionToggleThemeDark,
        icon: theme === 'dark' ? Sun : Moon,
        run: () => onToggleTheme(),
      },
      {
        id: 'toggle-lang',
        label: t.search.actionSwitchLang,
        icon: Globe,
        run: () => onToggleLocale(),
      },
      {
        id: 'export-md',
        label: t.search.actionExportMd,
        icon: Download,
        run: () => onExport('markdown'),
      },
      {
        id: 'export-json',
        label: t.search.actionExportJson,
        icon: Download,
        run: () => onExport('json'),
      },
      {
        id: 'print-view',
        label: t.search.actionPrint,
        icon: Printer,
        run: () => window.print(),
      },
    ];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((a) => a.label.replace(/\u00AD/g, '').toLowerCase().includes(q));
  }, [
    t,
    theme,
    query,
    onJumpToToday,
    onJumpToHabits,
    onJumpToMonth,
    onJumpToBingoYear,
    onJumpToCollections,
    onToggleTheme,
    onToggleLocale,
    onExport,
  ]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(null);
      setSearching(false);
      setActiveIndex(0);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await authFetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        if (res.ok) {
          setResults((await res.json()) as SearchResults);
          setActiveIndex(0);
        }
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Flat list of selectable items for Arrow/Enter keyboard control
  const flatHandlers = useMemo<Array<() => void>>(() => {
    if (query.trim().length < 2) {
      return quickActions.map((a) => () => {
        a.run();
        onClose();
      });
    }
    const handlers: Array<() => void> = [];
    for (const a of quickActions) {
      handlers.push(() => {
        a.run();
        onClose();
      });
    }
    if (results) {
      for (const e of results.entries) {
        handlers.push(() => {
          onJumpToEntryDate(e.entryDate);
          onClose();
        });
      }
      for (const c of results.bingo) {
        handlers.push(() => {
          onJumpToBingoYear(c.year);
          onClose();
        });
      }
      for (const _h of results.habits) {
        handlers.push(() => {
          onJumpToHabits();
          onClose();
        });
      }
      for (const _item of results.collections) {
        handlers.push(() => {
          onJumpToCollections();
          onClose();
        });
      }
    }
    return handlers;
  }, [
    query,
    quickActions,
    results,
    onClose,
    onJumpToEntryDate,
    onJumpToBingoYear,
    onJumpToHabits,
    onJumpToCollections,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowDown' && flatHandlers.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % flatHandlers.length);
      } else if (e.key === 'ArrowUp' && flatHandlers.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + flatHandlers.length) % flatHandlers.length);
      } else if (e.key === 'Enter' && flatHandlers[activeIndex]) {
        e.preventDefault();
        flatHandlers[activeIndex]();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, flatHandlers, activeIndex]);

  const totalDbResults = results
    ? results.entries.length +
      results.habits.length +
      results.bingo.length +
      results.collections.length
    : 0;

  let runningIdx = 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-14 sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label={t.search.buttonLabel}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-hairline bg-surface shadow-xl overflow-hidden animate-stamp"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-hairline px-4 py-3">
          <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder={t.search.placeholder}
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted/75 focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label={t.common.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
          {quickActions.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 text-xs font-semibold text-ink-muted">
                {t.search.quickActions}
              </p>
              {quickActions.map((action) => {
                const Icon = action.icon;
                const idx = runningIdx++;
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={action.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      action.run();
                      onClose();
                    }}
                    className={`w-full flex items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                      isSelected ? 'bg-accent/15 text-ink font-semibold' : 'text-ink hover:bg-surface-muted'
                    }`}
                  >
                    <Icon className="h-4 w-4 text-accent shrink-0" aria-hidden="true" />
                    <span className="truncate">{action.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {searching && (
            <p className="px-3 py-4 text-center text-xs text-ink-muted">{t.common.loading}</p>
          )}

          {!searching && query.trim().length >= 2 && totalDbResults === 0 && quickActions.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-ink-muted">{t.search.empty}</p>
          )}

          {results && results.entries.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 text-xs font-semibold text-ink-muted">
                {t.search.groupEntries}
              </p>
              {results.entries.map((entry) => {
                const idx = runningIdx++;
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onJumpToEntryDate(entry.entryDate);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                      isSelected ? 'bg-accent/15' : 'hover:bg-surface-muted'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <BulletSymbol
                        type={entry.type}
                        status={entry.status}
                        className="w-4 text-ink-muted shrink-0"
                      />
                      <span className="truncate text-ink">{entry.content}</span>
                    </span>
                    <span className="font-mono text-xs text-ink-muted tabular-nums shrink-0">
                      {entry.entryDate}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {results && results.bingo.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 text-xs font-semibold text-ink-muted">
                {t.search.groupBingo}
              </p>
              {results.bingo.map((cell) => {
                const idx = runningIdx++;
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={`${cell.year}-${cell.position}`}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onJumpToBingoYear(cell.year);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                      isSelected ? 'bg-accent/15' : 'hover:bg-surface-muted'
                    }`}
                  >
                    <span className="truncate text-ink">
                      {cell.completed ? '✓ ' : ''}
                      {cell.title}
                    </span>
                    <span className="font-mono text-xs text-ink-muted tabular-nums shrink-0">
                      {cell.year}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {results && results.habits.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 text-xs font-semibold text-ink-muted">
                {t.search.groupHabits}
              </p>
              {results.habits.map((h) => {
                const idx = runningIdx++;
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onJumpToHabits();
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                      isSelected ? 'bg-accent/15' : 'hover:bg-surface-muted'
                    }`}
                  >
                    <span className="truncate text-ink font-medium">{h.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          {results && results.collections.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 text-xs font-semibold text-ink-muted">
                {t.search.groupCollections}
              </p>
              {results.collections.map((item) => {
                const idx = runningIdx++;
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onJumpToCollections();
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                      isSelected ? 'bg-accent/15' : 'hover:bg-surface-muted'
                    }`}
                  >
                    <span className="truncate text-ink">{item.content}</span>
                    <span className="text-xs text-ink-muted shrink-0">
                      {item.collectionTitle}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-t border-hairline px-4 py-2 text-[11px] font-mono text-ink-muted">
          {t.search.hint}
        </div>
      </div>
    </div>
  );
}
