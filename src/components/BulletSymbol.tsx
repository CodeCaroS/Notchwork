import { getTranslations } from '../i18n/translations.ts';
import type { EntryStatus, EntryType, Locale } from '../shared/types.ts';

interface BulletSymbolProps {
  locale: Locale;
  type: EntryType;
  status: EntryStatus;
  className?: string;
}

export function BulletSymbol({ locale, type, status, className = '' }: BulletSymbolProps) {
  const t = getTranslations(locale).today;
  let glyph = '•';
  let label: string = t.statusOpen;

  if (type === 'event') {
    glyph = '○';
    label = t.typeEvent;
  } else if (type === 'note') {
    glyph = '–';
    label = t.typeNote;
  } else {
    switch (status) {
      case 'done':
        glyph = '×';
        label = t.statusDone;
        break;
      case 'migrated':
        glyph = '>';
        label = t.statusMigrated;
        break;
      case 'scheduled':
        glyph = '<';
        label = t.statusScheduled;
        break;
      case 'cancelled':
        glyph = '−';
        label = t.statusCancelled;
        break;
      default:
        glyph = '•';
        break;
    }
  }

  return (
    <span
      className={`font-mono font-semibold inline-flex items-center justify-center select-none ${className}`}
      role="img"
      aria-label={label}
    >
      {glyph}
    </span>
  );
}
