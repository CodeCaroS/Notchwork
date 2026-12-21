import { useState, type FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  HABIT_COLOR_SWATCHES,
  HABIT_SYMBOL_OPTIONS,
  type HabitWithDetails,
  type Locale,
} from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';

interface EditableLevel {
  id?: number;
  label: string;
  color: string;
  symbol: string;
}

interface HabitEditorModalProps {
  locale: Locale;
  initial?: HabitWithDetails | null;
  onClose: () => void;
  onSave: (payload: {
    id?: number;
    name: string;
    description: string | null;
    archived?: boolean;
    levels: EditableLevel[];
  }) => Promise<void>;
  onDelete?: (habitId: number) => Promise<void>;
}

export function HabitEditorModal({
  locale,
  initial,
  onClose,
  onSave,
  onDelete,
}: HabitEditorModalProps) {
  const t = getTranslations(locale);
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [archived, setArchived] = useState(initial?.archived ?? false);
  const [levels, setLevels] = useState<EditableLevel[]>(
    initial && initial.levels.length > 0
      ? initial.levels.map((l) => ({
          id: l.id,
          label: l.label,
          color: l.color,
          symbol: l.symbol,
        }))
      : [
          {
            label: locale === 'en' ? 'Light' : 'Kurz',
            color: '#5FA599',
            symbol: '◐',
          },
          {
            label: locale === 'en' ? 'Done' : 'Erledigt',
            color: '#264D47',
            symbol: '●',
          },
          {
            label: locale === 'en' ? 'Extra' : 'Intensiv',
            color: '#8C6D46',
            symbol: '★',
          },
        ],
  );
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddLevel = () => {
    if (levels.length >= 6) return;
    const nextColor = HABIT_COLOR_SWATCHES[levels.length % HABIT_COLOR_SWATCHES.length];
    const nextSymbol = HABIT_SYMBOL_OPTIONS[(levels.length + 2) % HABIT_SYMBOL_OPTIONS.length];
    setLevels((prev) => [...prev, { label: '', color: nextColor, symbol: nextSymbol }]);
  };

  const handleRemoveLevel = (idx: number) => {
    if (levels.length <= 1) return;
    setLevels((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateLevel = (idx: number, patch: Partial<EditableLevel>) => {
    setLevels((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    const cleanedLevels = levels
      .map((l) => ({ ...l, label: l.label.trim() }))
      .filter((l) => l.label.length > 0);
    if (!trimmedName || cleanedLevels.length === 0) {
      setError(t.common.errorGeneric);
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: initial?.id,
        name: trimmedName,
        description: description.trim() || null,
        archived: initial ? archived : false,
        levels: cleanedLevels,
      });
      onClose();
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initial || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(initial.id);
      onClose();
    } catch {
      setError(t.common.errorGeneric);
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="habit-editor-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-xl border border-hairline bg-surface"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-hairline px-6 py-4">
          <h2 id="habit-editor-title" className="font-display text-xl font-semibold text-ink">
            {initial ? t.habits.editHabit : t.habits.newHabit}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label={t.common.close}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col min-h-0 flex-1">
          <div className="overflow-y-auto px-6 py-5 space-y-5">
            {error && (
              <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}

            <div>
              <label htmlFor="habit-name" className="block text-sm font-semibold text-ink mb-1.5">
                {t.habits.formName}
              </label>
              <input
                id="habit-name"
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.habits.formNamePlaceholder}
                className="w-full min-h-[44px] rounded-lg border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>

            <div>
              <label htmlFor="habit-desc" className="block text-sm font-semibold text-ink mb-1.5">
                {t.habits.formDescription}
              </label>
              <input
                id="habit-desc"
                type="text"
                maxLength={280}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.habits.formDescriptionPlaceholder}
                className="w-full min-h-[44px] rounded-lg border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink">{t.habits.formLevels}</span>
                {levels.length < 6 && (
                  <button
                    type="button"
                    onClick={handleAddLevel}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-hairline bg-surface-muted px-3 py-1 text-xs font-semibold text-ink hover:bg-hairline/70 transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.habits.formAddLevel}</span>
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {levels.map((lvl, idx) => (
                  <div
                    key={lvl.id ?? `new-${idx}`}
                    className="rounded-lg border border-hairline bg-canvas p-3 space-y-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sm font-bold text-white"
                        style={{ backgroundColor: lvl.color }}
                        aria-hidden="true"
                      >
                        {lvl.symbol}
                      </span>
                      <input
                        type="text"
                        required
                        maxLength={40}
                        value={lvl.label}
                        onChange={(e) => handleUpdateLevel(idx, { label: e.target.value })}
                        placeholder={t.habits.formLevelPlaceholder}
                        className="flex-1 min-h-[40px] rounded-lg border border-hairline bg-surface px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-accent"
                      />
                      {levels.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLevel(idx)}
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-danger transition-colors"
                          aria-label={t.common.delete}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {HABIT_COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => handleUpdateLevel(idx, { color: hex })}
                            style={{ backgroundColor: hex }}
                            aria-label={hex}
                            className={`h-6 w-6 rounded-[4px] transition-transform ${
                              lvl.color === hex
                                ? 'ring-2 ring-ink ring-offset-2 ring-offset-canvas scale-110'
                                : 'opacity-80 hover:opacity-100'
                            }`}
                          />
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {HABIT_SYMBOL_OPTIONS.slice(0, 10).map((sym) => (
                          <button
                            key={sym}
                            type="button"
                            onClick={() => handleUpdateLevel(idx, { symbol: sym })}
                            className={`h-7 w-7 rounded-[4px] border text-xs font-bold transition-colors ${
                              lvl.symbol === sym
                                ? 'border-accent bg-accent text-accent-ink'
                                : 'border-hairline bg-surface text-ink hover:bg-surface-muted'
                            }`}
                          >
                            {sym}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {initial && (
              <label className="flex items-center gap-3 pt-1 text-sm text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={archived}
                  onChange={(e) => setArchived(e.target.checked)}
                  className="h-4 w-4 rounded border-hairline accent-[var(--nw-accent)]"
                />
                <span>{t.habits.formArchived}</span>
              </label>
            )}

            {initial && onDelete && (
              <div className="border-t border-hairline pt-4">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-danger hover:underline"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>{t.common.delete}</span>
                  </button>
                ) : (
                  <div className="rounded-lg border border-danger/40 bg-danger/10 p-3 space-y-3">
                    <p className="text-sm font-semibold text-danger">{t.habits.deleteConfirmTitle}</p>
                    <p className="text-xs text-ink-muted">{t.habits.deleteConfirmBody}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleDelete()}
                        className="min-h-[38px] rounded-lg bg-danger px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
                      >
                        {t.common.delete}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="min-h-[38px] rounded-lg border border-hairline bg-surface px-4 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                      >
                        {t.common.cancel}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-hairline px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-lg border border-hairline bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted transition-colors"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60 transition-colors"
            >
              {saving ? t.common.loading : t.common.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
