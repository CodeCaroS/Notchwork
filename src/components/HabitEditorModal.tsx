import { useState, type FormEvent } from 'react';
import { Button, Checkbox, TextField } from '@codecaros/joinery-react';
import { Plus, Trash2 } from 'lucide-react';
import { Sheet } from './Sheet.tsx';
import {
  HABIT_COLOR_SWATCHES,
  HABIT_SYMBOL_OPTIONS,
  type HabitWithDetails,
  type Locale,
} from '../shared/types.ts';
import { authFetch } from '../lib/api.ts';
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
  const [removing, setRemoving] = useState<{ idx: number; label: string; days: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAddLevel = () => {
    if (levels.length >= 6) return;
    const nextColor = HABIT_COLOR_SWATCHES[levels.length % HABIT_COLOR_SWATCHES.length];
    const nextSymbol = HABIT_SYMBOL_OPTIONS[(levels.length + 2) % HABIT_SYMBOL_OPTIONS.length];
    setLevels((prev) => [...prev, { label: '', color: nextColor, symbol: nextSymbol }]);
  };

  // Removing a level clears it from every day logged with it: count them first.
  const handleRemoveLevel = async (idx: number) => {
    if (levels.length <= 1) return;
    const level = levels[idx];
    if (!level.id || !initial) return dropLevel(idx);
    setSaving(true);
    try {
      const res = await authFetch('/api/habits?from=2000-01-01&to=2100-12-31');
      if (!res.ok) throw new Error('Count failed');
      const { habits } = (await res.json()) as { habits: HabitWithDetails[] };
      const logs = habits.find((habit) => habit.id === initial.id)?.logs ?? [];
      const days = logs.filter((log) => log.levelId === level.id).length;
      if (days === 0) dropLevel(idx);
      else setRemoving({ idx, label: level.label, days });
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setSaving(false);
    }
  };

  const dropLevel = (idx: number) => {
    setRemoving(null);
    setLevels((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateLevel = (idx: number, patch: Partial<EditableLevel>) => {
    setLevels((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    const cleanedLevels = levels.map((l) => ({ ...l, label: l.label.trim() }));
    if (!trimmedName || cleanedLevels.some((l) => l.label === '')) {
      setError(trimmedName ? t.habits.formLevelBlank : t.common.errorGeneric);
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
    <Sheet
      id="habit-editor"
      title={initial ? t.habits.editHabit : t.habits.newHabit}
      closeLabel={t.common.close}
      onClose={onClose}
      className="nw-sheet-wide"
    >
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col">
          <div className="space-y-5">
            {error && (
              <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}

            <div>
              <TextField
                id="habit-name"
                label={t.habits.formName}
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.habits.formNamePlaceholder}
              />
            </div>

            <div>
              <TextField
                id="habit-desc"
                label={t.habits.formDescription}
                type="text"
                maxLength={280}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.habits.formDescriptionPlaceholder}
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink">{t.habits.formLevels}</span>
                {levels.length < 6 && (
                  <Button variant="secondary" size="small" onClick={handleAddLevel}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.habits.formAddLevel}</span>
                  </Button>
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
                        aria-label={`${t.habits.formLevels} ${idx + 1}`}
                        className="min-w-0 flex-1 min-h-[40px] rounded-lg border border-hairline bg-surface px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-accent"
                      />
                      {levels.length > 1 && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleRemoveLevel(idx)}
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-danger transition-colors"
                          aria-label={t.common.delete}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {removing?.idx === idx && (
                      <div role="alert" className="space-y-2 rounded-lg border border-danger/40 bg-danger/10 p-3">
                        <p className="m-0 text-sm font-semibold text-danger">
                          {t.habits.removeLevelTitle.replace('{label}', () => removing.label)}
                        </p>
                        <p className="m-0 text-xs text-ink-muted">
                          {t.habits.removeLevelBody.replace('{n}', String(removing.days))}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Button variant="danger" size="small" onClick={() => dropLevel(idx)}>
                            {t.habits.removeLevelConfirm}
                          </Button>
                          <Button variant="secondary" size="small" onClick={() => setRemoving(null)}>
                            {t.common.cancel}
                          </Button>
                        </div>
                      </div>
                    )}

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
              <Checkbox
                id="habiteditormodal-check-1"
                label={t.habits.formArchived}
                checked={archived}
                onChange={(checked) => setArchived(checked)}
              />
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
                      <Button
                        variant="danger"
                        size="small"
                        disabled={saving}
                        onClick={() => void handleDelete()}
                      >
                        {t.common.delete}
                      </Button>
                      <Button
                        variant="secondary"
                        size="small"
                        onClick={() => setConfirmDelete(false)}
                      >
                        {t.common.cancel}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="sticky bottom-0 mt-5 flex items-center justify-end gap-3 border-t border-hairline bg-[var(--jn-color-raised)] pt-4">
            <Button variant="secondary" onClick={onClose}>
              {t.common.cancel}
            </Button>
            <Button variant="primary" type="submit" disabled={saving}>
              {saving ? t.common.loading : t.common.save}
            </Button>
          </div>
        </form>
    </Sheet>
  );
}
