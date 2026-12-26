import { useState } from 'react';
import { Download, FileJson, FileText, LogOut, Trash2 } from 'lucide-react';
import { Button, HoldButton, SegmentedControl, ToggleSwitch } from '@codecaros/joinery-react';
import { asText } from '../lib/joinery';
import { useDotGrid } from '../hooks/useDotGrid.ts';
import { usePageFont, type PageFont } from '../hooks/usePageFont.ts';
import type { Locale, ThemeMode, UserProfile } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import type { LegalDocType } from './LegalModal.tsx';

interface SettingsViewProps {
  profile: UserProfile;
  locale: Locale;
  theme: ThemeMode;
  highContrastSymbols: boolean;
  onChangeLocale: (next: Locale) => void;
  onChangeTheme: (next: ThemeMode) => void;
  onToggleHighContrast: () => void;
  onExport: (format: 'markdown' | 'json') => Promise<void>;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
  onOpenLegal: (doc: LegalDocType) => void;
}

export function SettingsView({
  profile,
  locale,
  theme,
  highContrastSymbols,
  onChangeLocale,
  onChangeTheme,
  onToggleHighContrast,
  onExport,
  onSignOut,
  onDeleteAccount,
  onOpenLegal,
}: SettingsViewProps) {
  const t = getTranslations(locale);
  const [exporting, setExporting] = useState<'markdown' | 'json' | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [dotGrid, setDotGrid] = useDotGrid();
  const [pageFont, setPageFont] = usePageFont();

  const handleExportClick = async (fmt: 'markdown' | 'json') => {
    setExporting(fmt);
    try {
      await onExport(fmt);
    } finally {
      setExporting(null);
    }
  };

  // Hold-to-confirm replaces a typed confirmation word: holding, or two separate presses for people who cannot hold.
  const handleConfirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await onDeleteAccount();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-3xl">
      <div className="border-b border-hairline pb-6">
        <h1 className="nw-title m-0 text-ink">
          <span className="nw-marked">{t.account.title}</span>
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">{t.account.subtitle}</p>
      </div>

      {/* Export section */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-ink">{t.account.exportHeading}</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-hairline bg-surface p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-ink">
                <FileText className="h-4 w-4 text-accent" aria-hidden="true" />
                <h3 className="text-sm font-semibold">{t.account.exportMarkdownTitle}</h3>
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                {t.account.exportMarkdownDesc}
              </p>
            </div>
            <Button
              variant="primary"
              disabled={exporting !== null}
              onClick={() => void handleExportClick('markdown')}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>
                {exporting === 'markdown' ? t.common.loading : t.account.exportMarkdownBtn}
              </span>
            </Button>
          </div>

          <div className="rounded-xl border border-hairline bg-surface p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-ink">
                <FileJson className="h-4 w-4 text-accent" aria-hidden="true" />
                <h3 className="text-sm font-semibold">{t.account.exportJsonTitle}</h3>
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">{t.account.exportJsonDesc}</p>
            </div>
            <Button
              variant="secondary"
              disabled={exporting !== null}
              onClick={() => void handleExportClick('json')}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{exporting === 'json' ? t.common.loading : t.account.exportJsonBtn}</span>
            </Button>
          </div>
        </div>
      </section>

      {/* Preferences */}
      <section className="rounded-xl border border-hairline bg-surface divide-y divide-hairline">
        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 id="language-label" className="text-sm font-semibold text-ink">{t.account.languageLabel}</h2>
            <p className="text-xs text-ink-muted">Deutsch / English</p>
          </div>
          <SegmentedControl
            label={t.account.languageLabel}
            value={locale}
            onChange={(value) => onChangeLocale(value as Locale)}
            options={[
              { value: 'de', label: 'Deutsch' },
              { value: 'en', label: 'English' },
            ]}
          />
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <h2 className="m-0 text-sm font-semibold text-ink">{t.account.themeLabel}</h2>
          <SegmentedControl
            label={t.account.themeLabel}
            value={theme}
            onChange={(value) => onChangeTheme(value as ThemeMode)}
            options={[
              { value: 'light', label: t.account.themeLight },
              { value: 'dark', label: t.account.themeDark },
            ]}
          />
        </div>

        <div className="p-5 space-y-1.5">
          <ToggleSwitch
            label={t.account.symbolsLabel}
            checked={highContrastSymbols}
            onChange={() => onToggleHighContrast()}
            aria-describedby="symbols-desc"
            className="w-full"
          />
          <p id="symbols-desc" className="text-xs text-ink-muted leading-relaxed max-w-md">
            {t.account.symbolsDesc}
          </p>
        </div>

        <div className="p-5 space-y-1.5">
          <ToggleSwitch
            label={t.account.dotGridLabel}
            checked={dotGrid}
            onChange={(next) => setDotGrid(next)}
            aria-describedby="dot-grid-desc"
            className="w-full"
          />
          <p id="dot-grid-desc" className="text-xs text-ink-muted leading-relaxed max-w-md">
            {t.account.dotGridDesc}
          </p>
        </div>

        <div className="p-5 space-y-2">
          <SegmentedControl
            label={t.account.pageFontLabel}
            options={[
              { value: 'sans', label: asText(<span className="nw-font-sans">{t.account.pageFontSans}</span>) },
              { value: 'classic', label: asText(<span className="nw-font-classic">{t.account.pageFontClassic}</span>) },
              { value: 'book', label: asText(<span className="nw-font-book">{t.account.pageFontBook}</span>) },
            ]}
            value={pageFont}
            onChange={(v) => setPageFont(v as PageFont)}
          />
          <p className="text-xs text-ink-muted leading-relaxed max-w-md">{t.account.pageFontDesc}</p>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5 max-w-md">
            <h2 className="text-sm font-semibold text-ink">{t.account.installHeading}</h2>
            <p className="text-xs text-ink-muted leading-relaxed">{t.account.installDesc}</p>
          </div>
          <PWAInstallButton locale={locale} showUnavailableNote />
        </div>
      </section>

      {/* Account info & Sign out */}
      <section className="rounded-xl border border-hairline bg-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-xs text-ink-muted">{t.account.emailLabel}</p>
          <p className="text-sm font-semibold text-ink">{profile.email}</p>
        </div>
        <Button variant="secondary" onClick={() => void onSignOut()}>
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{t.common.signOut}</span>
        </Button>
      </section>

      {/* Legal links */}
      <section className="flex flex-wrap items-center gap-6 text-sm text-ink-muted">
        <button
          type="button"
          onClick={() => onOpenLegal('imprint')}
          className="hover:text-ink underline underline-offset-4 transition-colors"
        >
          {t.auth.legalImprint}
        </button>
        <button
          type="button"
          onClick={() => onOpenLegal('privacy')}
          className="hover:text-ink underline underline-offset-4 transition-colors"
        >
          {t.auth.legalPrivacy}
        </button>
      </section>

      {/* Danger zone: One-click account deletion */}
      <section className="rounded-xl border border-danger/35 bg-surface p-5 space-y-3">
        <h2 className="text-sm font-semibold text-danger">{t.account.dangerHeading}</h2>
        <p className="text-xs text-ink-muted leading-relaxed max-w-[60ch]">
          {t.account.dangerDesc}
        </p>
        <HoldButton
          hint={t.account.deleteHoldHint}
          confirmLabel={t.account.deleteHoldConfirm}
          confirmedLabel={t.account.deleteHoldConfirmed}
          aria-disabled={deleting ? 'true' : undefined}
          onConfirm={() => void handleConfirmDelete()}
        >
          <Trash2 className="inline h-4 w-4 align-[-2px] mr-2" aria-hidden="true" />
          {deleting ? t.account.deleting : t.account.deleteAccountBtn}
        </HoldButton>
        <p className="text-xs text-ink-muted">{t.account.deleteHoldHint}</p>
      </section>
    </div>
  );
}
