import { Button, Dialog } from '@codecaros/joinery-react';
import type { Locale } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';

/** Lists the keyboard shortcuts. Opens with ?. */
export function ShortcutsDialog({
  locale,
  open,
  onClose,
}: {
  locale: Locale;
  open: boolean;
  onClose: () => void;
}) {
  const t = getTranslations(locale).shortcuts;
  const rows: Array<[string, string]> = [
    ['n  /', t.newEntry],
    ['t', t.today],
    ['j  ←', t.prevDay],
    ['k  →', t.nextDay],
    ['1–5', t.tabs],
    ['⌘K  Ctrl+K', t.search],
    ['?', t.help],
  ];
  return (
    <Dialog
      id="shortcuts"
      title={t.title}
      open={open}
      closeLabel={t.close}
      onClose={onClose}
      actions={
        <Button variant="secondary" onClick={onClose}>
          {t.close}
        </Button>
      }
    >
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        {rows.map(([keys, label]) => (
          <div key={keys} className="contents">
            <dt className="font-mono text-ink">{keys}</dt>
            <dd className="m-0 text-ink-muted">{label}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
