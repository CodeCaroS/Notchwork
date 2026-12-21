import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import type { Locale } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';

export function OfflineIndicator({ locale }: { locale: Locale }) {
  const isOnline = useOnlineStatus();
  const t = getTranslations(locale);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-4 z-50 md:bottom-4 inline-flex items-center gap-2 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-semibold text-ink shadow-md"
    >
      <WifiOff className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
      <span>{t.common.offline}</span>
    </div>
  );
}
