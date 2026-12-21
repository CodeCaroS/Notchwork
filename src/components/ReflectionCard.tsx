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
      className="nw-page rounded-xl pr-3 sm:pr-4"
      data-grid={dotGrid ? 'on' : 'off'}
      aria-labelledby="reflection-title"
      aria-busy={state === 'loading' || state === 'saving' || undefined}
    >
      <div className="nw-line items-start justify-between">
        <h2 id="reflection-title" className="nw-text text-base font-bold">
          {t.title}
        </h2>
        <span className="nw-text text-[0.875rem] text-ink-muted" role="status">
          {state === 'saving' ? t.saving : state === 'saved' ? t.saved : state === 'error' ? t.error : ''}
        </span>
      </div>
      {order.map((part) => (
        <label key={part} className="block">
          <span className="nw-text block pb-0">
            <span className="font-semibold">{t[part].label}</span>{' '}
            <span className="text-ink-muted">· {t[part].prompt}</span>
          </span>
          <textarea
            value={values[part]}
            disabled={state === 'loading'}
            onChange={(e) => change(part, e.target.value)}
            onBlur={() => flush(part)}
            rows={2}
            maxLength={2000}
            className="nw-text nw-write block w-full pt-0 min-h-[60px]"
            placeholder={t[part].placeholder}
          />
        </label>
      ))}
    </section>
  );
}
