import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { Button, Checkbox, Select, StatusMessage, TextField } from '@codecaros/joinery-react';
import { Plus, Shuffle } from 'lucide-react';
import { Sheet } from './Sheet.tsx';
import { getTranslations } from '../i18n/translations.ts';
import { IDEA_THEMES, ideasOf, randomIdeas } from '../shared/ideas.ts';
import type { Locale } from '../shared/types.ts';

const OWN = 'own';

interface IdeaPickerProps {
  id: string;
  locale: Locale;
  title: string;
  /** One sentence that nudges toward choosing few. */
  nudge: string;
  /** Most ideas that fit (free bingo squares, items of a list). */
  max: number;
  /** Titles already in use; they are not offered again. */
  taken?: readonly string[];
  confirmLabel: string;
  /** Offers to fill the rest at random (bingo). */
  fillLabel?: string;
  /** Name of the list to create; without it there is no name field. */
  listName?: { label: string; initial: string };
  /** A yes/no choice shown under the ideas (the free middle square). Takes one place. */
  option?: { label: string; initial: boolean };
  onClose: () => void;
  /** Resolves to false when saving failed: the picker stays open and keeps the choice. */
  onConfirm: (ideas: string[], extra: { listName: string; option: boolean }) => Promise<boolean>;
}

/** Suggestions by life area to pick from, plus ideas of one's own. */
export function IdeaPicker({
  id,
  locale,
  title,
  nudge,
  max,
  taken = [],
  confirmLabel,
  fillLabel,
  listName,
  option,
  onClose,
  onConfirm,
}: IdeaPickerProps) {
  const t = getTranslations(locale);
  const [themeId, setThemeId] = useState(IDEA_THEMES[0].id);
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState<string[]>([]);
  const [ownText, setOwnText] = useState('');
  const [name, setName] = useState(listName?.initial ?? '');
  const [optionOn, setOptionOn] = useState(option?.initial ?? false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const used = new Set(taken);
  const room = max - (optionOn ? 1 : 0);
  const pending = ownText.trim();
  const pendingCounts = pending !== '' && !picked.includes(pending) && !used.has(pending);
  const nameMissing = listName !== undefined && name.trim() === '';
  const total = picked.length + (pendingCounts ? 1 : 0);

  const theme = IDEA_THEMES.find((entry) => entry.id === themeId);
  const offered = (theme ? ideasOf(theme, locale) : own).filter((idea) => !used.has(idea));

  const pickedIn = (ideas: readonly string[]) => ideas.filter((idea) => picked.includes(idea)).length;
  const withCount = (label: string, count: number) => (count > 0 ? `${label} (${count})` : label);
  const options = [
    ...IDEA_THEMES.map((entry) => ({
      value: entry.id,
      label: withCount(entry.name[locale], pickedIn(ideasOf(entry, locale))),
    })),
    ...(own.length > 0 ? [{ value: OWN, label: withCount(t.ideas.own, pickedIn(own)) }] : []),
  ];

  const toggle = (idea: string, on: boolean) =>
    setPicked((current) => (on ? [...current, idea] : current.filter((entry) => entry !== idea)));

  const addOwn = () => {
    if (!pendingCounts || total > room) return;
    const suggested = IDEA_THEMES.some((entry) => ideasOf(entry, locale).includes(pending));
    if (!suggested && !own.includes(pending)) setOwn((current) => [...current, pending]);
    setPicked((current) => [...current, pending]);
    setOwnText('');
  };

  const fill = () => {
    const skip = new Set([...used, ...picked, pending]);
    setPicked((current) => [...current, ...randomIdeas(themeId, locale, skip, room - total)]);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // An idea still in the text field counts too: nobody should lose it to a missed "Add".
    const ideas = pendingCounts ? [...picked, pending] : picked;
    if (saving || nameMissing || ideas.length === 0 || ideas.length > room) return;
    setSaving(true);
    setFailed(false);
    const saved = await onConfirm(ideas, { listName: name.trim(), option: optionOn });
    if (saved) {
      onClose();
      return;
    }
    setSaving(false);
    setFailed(true);
  };

  return (
    <Sheet id={id} title={title} closeLabel={t.common.close} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <p className="m-0 text-sm text-ink-muted">{nudge}</p>

        {listName && (
          <TextField
            id={`${id}-name`}
            label={listName.label}
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}

        <Select id={`${id}-theme`} label={t.ideas.theme} options={options} value={themeId} onChange={setThemeId} />

        <fieldset className="m-0 max-h-[24dvh] shrink-0 space-y-2.5 sm:max-h-[38dvh] overflow-y-auto border-0 p-1">
          <legend className="sr-only">{theme ? theme.name[locale] : t.ideas.own}</legend>
          {offered.length === 0 && <p className="m-0 text-sm text-ink-muted">{t.ideas.noneLeft}</p>}
          {offered.map((idea, index) => {
            const checked = picked.includes(idea);
            return (
              <Checkbox
                key={idea}
                id={`${id}-${themeId}-${index}`}
                label={idea}
                checked={checked}
                disabled={!checked && total >= room}
                onChange={(on) => toggle(idea, on)}
              />
            );
          })}
        </fieldset>

        <div className="flex items-end gap-2">
          <TextField
            id={`${id}-own`}
            label={t.ideas.ownLabel}
            className="flex-1"
            maxLength={120}
            value={ownText}
            onChange={(e) => setOwnText(e.target.value)}
            onKeyDown={(e: KeyboardEvent) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              e.preventDefault();
              addOwn();
            }}
          />
          <Button variant="secondary" disabled={!pendingCounts || total > room} onClick={addOwn}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.ideas.add}</span>
          </Button>
        </div>

        {option && (
          <Checkbox
            id={`${id}-option`}
            label={option.label}
            checked={optionOn}
            disabled={!optionOn && total >= room}
            onChange={setOptionOn}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusMessage className="m-0 text-sm tabular-nums">
            {t.ideas.count.replace('{n}', String(total)).replace('{max}', String(room))}
          </StatusMessage>
          {fillLabel && (
            <Button variant="secondary" size="small" disabled={total >= room} onClick={fill}>
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{fillLabel}</span>
            </Button>
          )}
        </div>

        {failed && <StatusMessage tone="error">{t.common.errorGeneric}</StatusMessage>}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button variant="primary" type="submit" disabled={saving || nameMissing || total === 0 || total > room}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
