import { useState } from 'react';
import { Button } from '@codecaros/joinery-react';
import { Download, Smartphone } from 'lucide-react';
import { Sheet } from './Sheet.tsx';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import type { Locale } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';

interface PWAInstallButtonProps {
  locale: Locale;
  showUnavailableNote?: boolean;
}

export function PWAInstallButton({ locale, showUnavailableNote = false }: PWAInstallButtonProps) {
  const t = getTranslations(locale);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return showUnavailableNote ? (
      <p className="text-sm text-ink-muted">{t.account.installedAlready}</p>
    ) : null;
  }

  if (isInstallable) {
    return (
      <Button variant="primary" className="shrink-0" onClick={() => void install()}>
        <Download className="h-4 w-4" aria-hidden="true" />
        <span>{t.common.installApp}</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button variant="secondary" className="shrink-0" onClick={() => setShowIOSGuide(true)}>
          <Smartphone className="h-4 w-4" aria-hidden="true" />
          <span>{t.common.installIOS}</span>
        </Button>

        {showIOSGuide && (
          <Sheet
            id="ios-install"
            title={t.common.iosGuideTitle}
            closeLabel={t.common.close}
            onClose={() => setShowIOSGuide(false)}
          >
            <ol className="m-0 list-none space-y-2 p-0 text-sm text-ink-muted leading-relaxed">
              <li>1. {t.common.iosGuideStep1}</li>
              <li>2. {t.common.iosGuideStep2}</li>
            </ol>
          </Sheet>
        )}
      </>
    );
  }

  return showUnavailableNote ? (
    <p className="text-sm text-ink-muted leading-relaxed">{t.account.installNotReady}</p>
  ) : null;
}
