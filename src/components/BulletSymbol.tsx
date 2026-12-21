import type { EntryStatus, EntryType } from '../shared/types.ts';

interface BulletSymbolProps {
  type: EntryType;
  status: EntryStatus;
  className?: string;
}

export function BulletSymbol({ type, status, className = '' }: BulletSymbolProps) {
  let glyph = '•';
  let label = 'Task';

  if (type === 'event') {
    glyph = '○';
    label = 'Event';
  } else if (type === 'note') {
    glyph = '–';
    label = 'Note';
  } else {
    switch (status) {
      case 'done':
        glyph = '×';
        label = 'Done';
        break;
      case 'migrated':
        glyph = '>';
        label = 'Migrated';
        break;
      case 'scheduled':
        glyph = '<';
        label = 'Scheduled';
        break;
      case 'cancelled':
        glyph = '−';
        label = 'Cancelled';
        break;
      default:
        glyph = '•';
        label = 'Open task';
        break;
    }
  }

  return (
    <span
      className={`font-mono font-semibold inline-flex items-center justify-center select-none ${className}`}
      aria-label={label}
    >
      {glyph}
    </span>
  );
}
