export type Locale = 'de' | 'en';
export type ThemeMode = 'light' | 'dark';
export type EntryType = 'task' | 'event' | 'note';
export type EntryStatus = 'open' | 'done' | 'migrated' | 'scheduled' | 'cancelled';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  locale: Locale;
  theme: ThemeMode;
  highContrastSymbols: boolean;
  createdAt: string;
}

export interface JournalEntry {
  id: number;
  entryDate: string; // YYYY-MM-DD
  type: EntryType;
  status: EntryStatus;
  priority: boolean;
  /** Future-log entry: belongs to its month, not to a day yet. */
  monthOnly: boolean;
  content: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface HabitLevel {
  id: number;
  habitId: number;
  rank: number;
  label: string;
  color: string;
  symbol: string;
}

export interface HabitLog {
  id: number;
  habitId: number;
  logDate: string; // YYYY-MM-DD
  levelId: number | null;
  note: string | null;
}

export interface HabitWithDetails {
  id: number;
  name: string;
  description: string | null;
  sortOrder: number;
  archived: boolean;
  createdAt: string;
  levels: HabitLevel[];
  logs: HabitLog[];
}

export const HABIT_SYMBOL_OPTIONS = [
  '○',
  '◐',
  '◑',
  '●',
  '▲',
  '◆',
  '■',
  '★',
  '✦',
  '＋',
  '×',
  '✓',
  '▪',
  '◇',
] as const;

export const HABIT_COLOR_SWATCHES = [
  '#264D47', // forest pine
  '#3A6B63', // sage slate
  '#5FA599', // sea moss
  '#3F5E78', // indigo steel
  '#6E5E8A', // muted plum
  '#8C6D46', // warm oak
  '#B87D3B', // ochre
  '#B85A3A', // burnt clay
  '#9E4747', // brick red
  '#4A4D48', // charcoal lichen
] as const;

export function formatDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysISO(iso: string, delta: number): string {
  const dt = parseDateISO(iso);
  dt.setDate(dt.getDate() + delta);
  return formatDateISO(dt);
}

export function getMonthKey(iso: string): string {
  return iso.slice(0, 7);
}

export interface BingoCell {
  id?: number;
  year: number;
  position: number; // 0..24
  title: string;
  note: string | null;
  completed: boolean;
  completedAt: string | null;
  isFree: boolean;
}

export interface CollectionItem {
  id: number;
  collectionId: number;
  content: string;
  note: string | null;
  done: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface CollectionWithItems {
  id: number;
  title: string;
  description: string | null;
  sortOrder: number;
  createdAt: string;
  items: CollectionItem[];
}

export interface SearchResults {
  entries: Array<{ id: number; entryDate: string; type: EntryType; status: EntryStatus; content: string }>;
  habits: Array<{ id: number; name: string; description: string | null }>;
  bingo: Array<{ year: number; position: number; title: string; completed: boolean }>;
  collections: Array<{ id: number; collectionId: number; collectionTitle: string; content: string; done: boolean }>;
}

export interface FutureLogItem {
  id: number;
  entryDate: string;
  type: EntryType;
  status: EntryStatus;
  priority: boolean;
  content: string;
  monthOnly: boolean;
}

export interface FutureMonthSummary {
  monthKey: string;
  total: number;
  openTasks: number;
  items: FutureLogItem[];
}

export const BINGO_LINES: readonly number[][] = [
  // Rows
  [0, 1, 2, 3, 4],
  [5, 6, 7, 8, 9],
  [10, 11, 12, 13, 14],
  [15, 16, 17, 18, 19],
  [20, 21, 22, 23, 24],
  // Columns
  [0, 5, 10, 15, 20],
  [1, 6, 11, 16, 21],
  [2, 7, 12, 17, 22],
  [3, 8, 13, 18, 23],
  [4, 9, 14, 19, 24],
  // Diagonals
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20],
];

export function getCompletedBingoLines(cells: BingoCell[]): {
  lineIndices: number[];
  winningPositions: Set<number>;
} {
  const completedSet = new Set<number>();
  for (const cell of cells) {
    if (cell.completed || cell.isFree) {
      completedSet.add(cell.position);
    }
  }
  const lineIndices: number[] = [];
  const winningPositions = new Set<number>();
  BINGO_LINES.forEach((line, idx) => {
    if (line.every((pos) => completedSet.has(pos))) {
      lineIndices.push(idx);
      for (const pos of line) winningPositions.add(pos);
    }
  });
  return { lineIndices, winningPositions };
}

