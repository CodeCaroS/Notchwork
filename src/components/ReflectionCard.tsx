import { useEffect, useRef, useState } from 'react';
import type { Locale } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { authFetch } from '../lib/api.ts';
import { enqueue, newLocalId, outboxItems, RETRY_MS, type FlushResult } from '../lib/outbox.ts';
import { useDotGrid } from '../hooks/useDotGrid.ts';

type Part = 'morning' | 'evening';

interface ReflectionCardProps {
  date: string; // YYYY-MM-DD
  locale: Locale;
  /** Sends the outbox; the app handles what else was waiting in it. */
  onSync: () => Promise<FlushResult>;
}

/**
 * Daily reflection from the bullet journal method: one line in the morning
 * (what matters today) and one in the evening (what went well, what to keep).
 * Saves on its own a moment after typing stops and when the field loses focus.
 */
export function ReflectionCard(props: ReflectionCardProps) {
  // A fresh card per day: no text of one day can end up under another.
  return <ReflectionOfDay key={props.date} {...props} />;
}

const outboxKey = (date: string, part: Part) => `reflection:${date}:${part}`;

/** Text of this part that still waits to be sent; it is newer than the server's. */
function pendingText(date: string, part: Part): string | undefined {
  const item = outboxItems().find((entry) => entry.key === outboxKey(date, part));
  return item && (JSON.parse(item.body) as Partial<Record<Part, string>>)[part];
}

function ReflectionOfDay({ date, locale, onSync }: ReflectionCardProps) {
  const t = getTranslations(locale).reflection;
  const [dotGrid] = useDotGrid();
  const [values, setValues] = useState<Record<Part, string>>({ morning: '', evening: '' });
  // What was handed over last. A ref: typing on and undoing must compare with the latest.
  const handedOver = useRef<Record<Part, string>>({ morning: '', evening: '' });
  // Until the stored text is known the fields stay locked, so nothing overwrites it unseen.
  const [loaded, setLoaded] = useState(false);
  const [state, setState] = useState<'idle' | 'loading' | 'saving' | 'saved' | 'offline' | 'error'>('loading');
  const timers = useRef<Partial<Record<Part, ReturnType<typeof setTimeout>>>>({});

  useEffect(() => {
    if (loaded) return;
    let cancelled = false;
    const load = async () => {
      setState('loading');
      try {
        const res = await authFetch(`/api/reflections?date=${date}`);
        if (!res.ok) throw new Error('load failed');
        const { reflection } = (await res.json()) as { reflection: Record<Part, string> };
        if (cancelled) return;
        const next = {
          morning: pendingText(date, 'morning') ?? reflection.morning ?? '',
          evening: pendingText(date, 'evening') ?? reflection.evening ?? '',
        };
        setValues(next);
        handedOver.current = next;
        setLoaded(true);
        setState('idle');
      } catch {
        if (!cancelled) setState('error');
      }
    };
    void load();
    // The server may be back without the browser ever having been offline.
    const timer = window.setInterval(load, RETRY_MS);
    window.addEventListener('online', load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('online', load);
    };
  }, [date, loaded]);

  // Saving goes through the outbox, so text written offline is sent later.
  const save = async (part: Part, text: string) => {
    if (text === handedOver.current[part]) return;
    const before = handedOver.current[part];
    handedOver.current = { ...handedOver.current, [part]: text };
    setState('saving');
    const localId = newLocalId();
    enqueue({
      localId,
      key: outboxKey(date, part),
      url: '/api/reflections',
      method: 'PUT',
      body: JSON.stringify({ date, [part]: text }),
    });
    const { rejected } = await onSync();
    if (rejected.some((item) => item.localId === localId)) {
      handedOver.current = { ...handedOver.current, [part]: before };
      setState('error');
    } else setState(outboxItems().some((item) => item.localId === localId) ? 'offline' : 'saved');
  };

  const change = (part: Part, text: string) => {
    setValues((prev) => ({ ...prev, [part]: text }));
    clearTimeout(timers.current[part]);
    timers.current[part] = setTimeout(() => void save(part, text), 900);
  };

  const flush = (part: Part) => {
    clearTimeout(timers.current[part]);
    if (loaded) void save(part, values[part]);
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
          {state === 'saving' ? t.saving : state === 'saved' ? t.saved : state === 'offline' ? t.offline : state === 'error' ? (loaded ? t.error : t.loadError) : ''}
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
            disabled={!loaded}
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
