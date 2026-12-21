import { useEffect, useRef, useState } from 'react';
import type { Locale } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { authFetch } from '../lib/api.ts';
import { useDotGrid } from '../hooks/useDotGrid.ts';

type Part = 'morning' | 'evening';

interface ReflectionCardProps {
  date: string; // YYYY-MM-DD
  locale: Locale;
}

/**
 * Daily reflection from the bullet journal method: one line in the morning
 * (what matters today) and one in the evening (what went well, what to keep).
 * Saves on its own a moment after typing stops and when the field loses focus.
 */
export function ReflectionCard({ date, locale }: ReflectionCardProps) {
  const t = getTranslations(locale).reflection;
  const [dotGrid] = useDotGrid();
  const [values, setValues] = useState<Record<Part, string>>({ morning: '', evening: '' });
  const [saved, setSaved] = useState<Record<Part, string>>({ morning: '', evening: '' });
  const [state, setState] = useState<'idle' | 'loading' | 'saving' | 'saved' | 'error'>('loading');
  const timers = useRef<Partial<Record<Part, ReturnType<typeof setTimeout>>>>({});

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    void (async () => {
      try {
        const res = await authFetch(`/api/reflections?date=${date}`);
        if (!res.ok) throw new Error('load failed');
        const { reflection } = (await res.json()) as { reflection: Record<Part, string> };
        if (cancelled) return;
        const next = { morning: reflection.morning ?? '', evening: reflection.evening ?? '' };
        setValues(next);
        setSaved(next);
        setState('idle');
      } catch {
        if (!cancelled) setState('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [date]);

  const save = async (part: Part, text: string) => {
    if (text === saved[part]) return;
    setState('saving');
    try {
      const res = await authFetch('/api/reflections', {
        method: 'PUT',
        body: JSON.stringify({ date, [part]: text }),
      });
      if (!res.ok) throw new Error('save failed');
      setSaved((prev) => ({ ...prev, [part]: text }));
      setState('saved');
    } catch {
      setState('error');
    }
  };

  const change = (part: Part, text: string) => {
    setValues((prev) => ({ ...prev, [part]: text }));
    clearTimeout(timers.current[part]);
    timers.current[part] = setTimeout(() => void save(part, text), 900);
  };

  const flush = (part: Part) => {
    clearTimeout(timers.current[part]);
    void save(part, values[part]);
  };

  // Evening first once the afternoon has started.
  const order: Part[] = new Date().getHours() >= 15 ? ['evening', 'morning'] : ['morning', 'evening'];

  return (
    <section
      className="nw-page rounded-xl border border-hairline bg-surface px-3 sm:px-4"
      data-grid={dotGrid ? 'on' : 'off'}
      aria-labelledby="reflection-title"
      aria-busy={state === 'loading' || state === 'saving' || undefined}
    >
      <div className="nw-line justify-between">
        <h2 id="reflection-title" className="m-0 text-base font-bold text-ink">
          {t.title}
        </h2>
        <span className="text-xs text-ink-muted" role="status">
          {state === 'saving' ? t.saving : state === 'saved' ? t.saved : state === 'error' ? t.error : ''}
        </span>
      </div>
      {order.map((part) => (
        <label key={part} className="block pb-3">
          <span className="block text-sm font-semibold text-ink">{t[part].label}</span>
          <span className="block text-xs text-ink-muted">{t[part].prompt}</span>
          <textarea
            value={values[part]}
            disabled={state === 'loading'}
            onChange={(e) => change(part, e.target.value)}
            onBlur={() => flush(part)}
            rows={2}
            maxLength={2000}
            className="nw-text mt-1 block w-full resize-y border-0 border-b border-dashed border-hairline bg-transparent px-1 py-0 text-ink placeholder:text-ink-muted/60 focus-visible:outline-none focus-visible:border-accent"
            placeholder={t[part].placeholder}
          />
        </label>
      ))}
    </section>
  );
}
