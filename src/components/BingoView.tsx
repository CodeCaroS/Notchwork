import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  Printer,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatDateISO,
  getCompletedBingoLines,
  type BingoCell,
  type Locale,
} from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';

interface BingoViewProps {
  locale: Locale;
  year: number;
  cells: BingoCell[];
  loading: boolean;
  onChangeYear: (year: number) => void;
  onSaveCell: (cell: BingoCell) => Promise<void>;
  onSaveBulk: (year: number, cells: BingoCell[]) => Promise<void>;
  onLoadStarters: (year: number) => Promise<void>;
  onClearYear: (year: number) => Promise<void>;
  onNotify: (msg: string) => void;
}

function normalizeBoard(year: number, existing: BingoCell[]): BingoCell[] {
  const byPos = new Map<number, BingoCell>();
  for (const c of existing) byPos.set(c.position, c);
  const full: BingoCell[] = [];
  for (let pos = 0; pos < 25; pos++) {
    const found = byPos.get(pos);
    full.push(
      found ?? {
        year,
        position: pos,
        title: '',
        note: null,
        completed: false,
        completedAt: null,
        isFree: false,
      },
    );
  }
  return full;
}

export function BingoView({
  locale,
  year,
  cells,
  loading,
  onChangeYear,
  onSaveCell,
  onSaveBulk,
  onLoadStarters,
  onClearYear,
  onNotify,
}: BingoViewProps) {
  const t = getTranslations(locale);
  const [quickEdit, setQuickEdit] = useState(false);
  const [draftTitles, setDraftTitles] = useState<string[]>([]);
  const [editingCell, setEditingCell] = useState<BingoCell | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  const board = useMemo(() => normalizeBoard(year, cells), [year, cells]);
  const hasAnyTitle = useMemo(() => board.some((c) => c.title.trim().length > 0 || c.isFree), [board]);
  const { lineIndices, winningPositions } = useMemo(() => getCompletedBingoLines(board), [board]);
  const completedCount = useMemo(
    () => board.filter((c) => c.completed || c.isFree).length,
    [board],
  );

  const enterQuickEdit = () => {
    setDraftTitles(board.map((c) => c.title));
    setQuickEdit(true);
  };

  const saveQuickEdit = async () => {
    setSaving(true);
    try {
      const updated = board.map((c, idx) => ({
        ...c,
        title: (draftTitles[idx] ?? '').trim(),
      }));
      await onSaveBulk(year, updated);
      setQuickEdit(false);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCell = (cell: BingoCell) => {
    if (quickEdit) return;
    if (!cell.title.trim() && !cell.isFree) {
      setEditingCell(cell);
      return;
    }
    const nextCompleted = !cell.completed;
    void onSaveCell({
      ...cell,
      completed: nextCompleted,
      completedAt: nextCompleted ? formatDateISO(new Date()) : null,
    });
  };

  const handleShuffle = async () => {
    const fixedCenter = board[12].isFree;
    const indices = board
      .map((_, i) => i)
      .filter((i) => !(fixedCenter && i === 12));
    const pool = indices.map((i) => ({
      title: board[i].title,
      note: board[i].note,
      completed: board[i].completed,
      completedAt: board[i].completedAt,
      isFree: board[i].isFree,
    }));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    const next = board.map((cell, idx) => {
      if (fixedCenter && idx === 12) return cell;
      const pIdx = indices.indexOf(idx);
      const item = pool[pIdx];
      return {
        ...cell,
        ...item,
      };
    });
    setSaving(true);
    try {
      await onSaveBulk(year, next);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCell) return;
    setSaving(true);
    try {
      await onSaveCell({
        ...editingCell,
        title: editingCell.title.trim(),
        note: editingCell.note?.trim() || null,
        completed: editingCell.isFree ? true : editingCell.completed,
        completedAt:
          editingCell.completed || editingCell.isFree
            ? editingCell.completedAt || formatDateISO(new Date())
            : null,
      });
      setEditingCell(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-3 border-b border-hairline pb-4 sm:gap-4 sm:pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-ink">
            {t.bingo.title} {year}
          </h1>
          <p className="mt-1.5 hidden text-sm text-ink-muted max-w-[60ch] sm:block">
            {t.bingo.subtitle}
          </p>
          <div className="mt-2.5 flex items-center gap-3 text-xs font-mono text-ink-muted tabular-nums">
            <span>
              <strong className="text-ink">{completedCount} / 25</strong> {t.bingo.completedLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className={lineIndices.length > 0 ? 'text-accent' : 'text-ink'}>
                {lineIndices.length}
              </strong>{' '}
              {t.bingo.linesLabel}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-hairline bg-surface">
            <button
              type="button"
              onClick={() => {
                setQuickEdit(false);
                onChangeYear(year - 1);
              }}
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
              onClick={() => {
                setQuickEdit(false);
                onChangeYear(year + 1);
              }}
              className="inline-flex min-h-[42px] min-w-[38px] items-center justify-center rounded-r-lg text-ink hover:bg-surface-muted transition-colors"
              aria-label={String(year + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {quickEdit ? (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveQuickEdit()}
                className="min-h-[42px] rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {t.bingo.doneEditing}
              </button>
              <button
                type="button"
                onClick={() => setQuickEdit(false)}
                className="min-h-[42px] rounded-lg border border-hairline bg-surface px-3.5 py-2 text-sm font-semibold text-ink hover:bg-surface-muted transition-colors whitespace-nowrap"
              >
                {t.common.cancel}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={enterQuickEdit}
              className="min-h-[42px] rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover transition-colors whitespace-nowrap"
            >
              {t.bingo.quickEdit}
            </button>
          )}
        </div>
      </div>

      {/* Bingo line achieved banner */}
      {lineIndices.length > 0 && !quickEdit && (
        <div
          role="status"
          className="animate-stamp rounded-xl border border-accent/50 bg-accent/10 px-5 py-3.5 flex items-center justify-between gap-4"
        >
          <p className="font-display text-base font-semibold text-ink">
            {lineIndices.length === 1
              ? t.bingo.lineBannerSingle
              : `${lineIndices.length} ${t.bingo.lineBannerMulti}`}
          </p>
          <span className="font-mono text-xs font-semibold text-accent tabular-nums">
            {completedCount}/25
          </span>
        </div>
      )}

      {/* Action toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="text-ink-muted">{t.bingo.clickHint}</span>
        <div className="flex flex-wrap items-center gap-2">
          {!hasAnyTitle && !quickEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void onLoadStarters(year)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-accent/50 bg-accent/10 px-3 py-1.5 font-semibold text-accent hover:bg-accent hover:text-accent-ink transition-colors whitespace-nowrap"
            >
              <span>{t.bingo.loadIdeas}</span>
            </button>
          )}
          {hasAnyTitle && !quickEdit && (
            <>
              <button
                type="button"
                onClick={() => {
                  const rows: string[] = [`## ${t.bingo.title} ${year}`, '', '| 1 | 2 | 3 | 4 | 5 |', '| --- | --- | --- | --- | --- |'];
                  for (let r = 0; r < 5; r++) {
                    const cols: string[] = [];
                    for (let c = 0; c < 5; c++) {
                      const cell = board[r * 5 + c];
                      const safe = (cell.title || '').replace(/\|/g, '\\|');
                      cols.push(cell.completed || cell.isFree ? `✓ ${safe}` : safe || ' ');
                    }
                    rows.push(`| ${cols.join(' | ')} |`);
                  }
                  navigator.clipboard
                    .writeText(rows.join('\n'))
                    .then(() => onNotify(t.common.copied))
                    .catch(() => onNotify(t.common.errorGeneric));
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 font-semibold text-ink hover:bg-surface-muted transition-colors whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.common.copyMarkdown}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 font-semibold text-ink hover:bg-surface-muted transition-colors whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.common.print}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleShuffle()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 font-semibold text-ink hover:bg-surface-muted transition-colors whitespace-nowrap"
              >
                <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.bingo.shuffle}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowClearConfirm(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 font-semibold text-ink-muted hover:text-danger transition-colors whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.bingo.clearYear}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* 5×5 Bingo Board */}
      {loading ? (
        <div className="grid grid-cols-5 gap-2 sm:gap-3">
          {Array.from({ length: 25 }).map((_, i) => (
            <div key={i} className="aspect-square rounded-lg border border-hairline bg-surface animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-hairline bg-surface p-2.5 sm:p-4">
          <div className="grid grid-cols-5 gap-2 sm:gap-3">
            {board.map((cell, idx) => {
              const isDone = cell.completed || cell.isFree;
              const isWinning = winningPositions.has(cell.position);

              if (quickEdit) {
                return (
                  <div
                    key={cell.position}
                    className="aspect-square rounded-lg border border-hairline bg-canvas p-1.5 sm:p-2.5 flex flex-col justify-between"
                  >
                    <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                      {cell.position + 1}
                    </span>
                    <textarea
                      value={draftTitles[idx] ?? ''}
                      onChange={(e) => {
                        const next = [...draftTitles];
                        next[idx] = e.target.value;
                        setDraftTitles(next);
                      }}
                      maxLength={120}
                      placeholder={t.bingo.emptyCellPlaceholder}
                      className="h-full w-full resize-none bg-transparent text-[11px] sm:text-xs font-medium text-ink placeholder:text-ink-muted/60 focus-visible:outline-none leading-snug"
                    />
                  </div>
                );
              }

              return (
                <div
                  key={cell.position}
                  className={`group relative aspect-square rounded-lg border transition-all duration-150 ${
                    isWinning
                      ? 'border-accent bg-accent text-accent-ink shadow-sm'
                      : isDone
                        ? 'border-accent/60 bg-accent/15 text-ink'
                        : 'border-hairline bg-canvas text-ink hover:border-ink-muted/60 hover:bg-surface-muted/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleCell(cell)}
                    aria-pressed={isDone}
                    className="flex h-full w-full flex-col items-center justify-center p-1.5 sm:p-3 text-center focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent rounded-lg"
                  >
                    {/* Quiet top-left index / joker */}
                    <span
                      className={`absolute left-1.5 top-1 text-[9px] sm:text-[10px] font-mono tabular-nums ${
                        isWinning ? 'text-accent-ink/75' : 'text-ink-muted'
                      }`}
                    >
                      {cell.isFree ? t.bingo.jokerBadge : cell.position + 1}
                    </span>

                    {/* Completed checkmark stamp */}
                    {isDone && (
                      <span
                        className={`animate-stamp absolute right-1.5 top-1 inline-flex h-4 w-4 items-center justify-center rounded-full ${
                          isWinning
                            ? 'bg-accent-ink text-accent'
                            : 'bg-accent text-accent-ink'
                        }`}
                        aria-hidden="true"
                      >
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}

                    <span
                      className={`text-[10px] sm:text-xs md:text-sm font-medium leading-tight break-words line-clamp-4 ${
                        !cell.title && !cell.isFree
                          ? 'text-ink-muted/60 italic font-normal'
                          : isDone && !isWinning
                            ? 'line-through decoration-accent/60'
                            : ''
                      }`}
                    >
                      {cell.title || (cell.isFree ? t.bingo.jokerBadge : '+')}
                    </span>

                    {cell.completedAt && !isWinning && (
                      <span className="hidden md:block absolute bottom-1.5 font-mono text-[9px] text-ink-muted tabular-nums">
                        {cell.completedAt}
                      </span>
                    )}
                  </button>

                  {/* Edit trigger */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingCell(cell);
                    }}
                    aria-label={t.common.edit}
                    className={`absolute bottom-1 right-1 inline-flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-md opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 transition-opacity ${
                      isWinning
                        ? 'text-accent-ink hover:bg-black/10'
                        : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Single cell edit modal */}
      {editingCell && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bingo-cell-modal-title"
          onClick={() => setEditingCell(null)}
        >
          <form
            onSubmit={(e) => void handleSaveModal(e)}
            className="w-full max-w-md rounded-xl border border-hairline bg-surface p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <h2 id="bingo-cell-modal-title" className="font-display text-xl font-semibold text-ink">
                {t.bingo.editModalTitle} #{editingCell.position + 1}
              </h2>
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted"
                aria-label={t.common.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label htmlFor="bingo-title" className="block text-xs font-semibold text-ink mb-1.5">
                {t.bingo.fieldTitle}
              </label>
              <input
                id="bingo-title"
                type="text"
                maxLength={120}
                value={editingCell.title}
                onChange={(e) => setEditingCell({ ...editingCell, title: e.target.value })}
                placeholder={t.bingo.emptyCellPlaceholder}
                className="w-full min-h-[44px] rounded-lg border border-hairline bg-canvas px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>

            <div>
              <label htmlFor="bingo-note" className="block text-xs font-semibold text-ink mb-1.5">
                {t.bingo.fieldNote}
              </label>
              <textarea
                id="bingo-note"
                rows={3}
                maxLength={500}
                value={editingCell.note ?? ''}
                onChange={(e) => setEditingCell({ ...editingCell, note: e.target.value })}
                className="w-full rounded-lg border border-hairline bg-canvas p-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-center gap-3 text-sm text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingCell.completed || editingCell.isFree}
                  disabled={editingCell.isFree}
                  onChange={(e) =>
                    setEditingCell({
                      ...editingCell,
                      completed: e.target.checked,
                      completedAt: e.target.checked
                        ? editingCell.completedAt || formatDateISO(new Date())
                        : null,
                    })
                  }
                  className="h-4 w-4 rounded accent-[var(--nw-accent)]"
                />
                <span>{t.bingo.fieldCompleted}</span>
              </label>

              {editingCell.completed && !editingCell.isFree && (
                <div>
                  <label htmlFor="bingo-date" className="block text-xs font-semibold text-ink mb-1">
                    {t.bingo.fieldCompletedDate}
                  </label>
                  <input
                    id="bingo-date"
                    type="date"
                    value={editingCell.completedAt ?? formatDateISO(new Date())}
                    onChange={(e) =>
                      setEditingCell({ ...editingCell, completedAt: e.target.value })
                    }
                    className="min-h-[40px] rounded-lg border border-hairline bg-canvas px-3 text-xs font-mono text-ink"
                  />
                </div>
              )}

              <label className="flex items-center gap-3 text-sm text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingCell.isFree}
                  onChange={(e) =>
                    setEditingCell({
                      ...editingCell,
                      isFree: e.target.checked,
                      completed: e.target.checked ? true : editingCell.completed,
                    })
                  }
                  className="h-4 w-4 rounded accent-[var(--nw-accent)]"
                />
                <span>{t.bingo.fieldFree}</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="min-h-[42px] rounded-lg border border-hairline bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Clear board confirmation modal */}
      {showClearConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowClearConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-hairline bg-surface p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-semibold text-ink">
              {t.bingo.clearConfirmTitle}
            </h3>
            <p className="text-sm text-ink-muted">{t.bingo.clearConfirmBody}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="min-h-[40px] rounded-lg border border-hairline bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setSaving(true);
                  void onClearYear(year).finally(() => {
                    setSaving(false);
                    setShowClearConfirm(false);
                  });
                }}
                className="min-h-[40px] rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
              >
                {t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
