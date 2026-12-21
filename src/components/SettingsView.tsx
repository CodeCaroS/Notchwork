import { useState } from 'react';
import { Download, FileJson, FileText, LogOut, Moon, Sun, Trash2, X } from 'lucide-react';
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
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [deleting, setDeleting] = useState(false);

  const handleExportClick = async (fmt: 'markdown' | 'json') => {
    setExporting(fmt);
    try {
      await onExport(fmt);
    } finally {
      setExporting(null);
    }
  };

  const canConfirmDelete = confirmWord.trim().toUpperCase() === t.account.deleteConfirmWord;

  const handleConfirmDelete = async () => {
    if (!canConfirmDelete) return;
    setDeleting(true);
    try {
      await onDeleteAccount();
    } finally {
      setDeleting(false);
      setShowDeleteModal(false);
      setConfirmWord('');
    }
  };

  return (
    <div className="space-y-8 max-w-3xl">
      <div className="border-b border-hairline pb-6">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
          {t.account.title}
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
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExportClick('markdown')}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60 transition-colors"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>
                {exporting === 'markdown' ? t.common.loading : t.account.exportMarkdownBtn}
              </span>
            </button>
          </div>

          <div className="rounded-xl border border-hairline bg-surface p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-ink">
                <FileJson className="h-4 w-4 text-accent" aria-hidden="true" />
                <h3 className="text-sm font-semibold">{t.account.exportJsonTitle}</h3>
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">{t.account.exportJsonDesc}</p>
            </div>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExportClick('json')}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-hairline bg-surface-muted px-4 py-2 text-sm font-semibold text-ink hover:bg-hairline/70 disabled:opacity-60 transition-colors"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{exporting === 'json' ? t.common.loading : t.account.exportJsonBtn}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Preferences */}
      <section className="rounded-xl border border-hairline bg-surface divide-y divide-hairline">
        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-ink">{t.account.languageLabel}</h2>
            <p className="text-xs text-ink-muted">Deutsch / English</p>
          </div>
          <div className="inline-flex rounded-lg border border-hairline bg-canvas p-1">
            <button
              type="button"
              onClick={() => onChangeLocale('de')}
              className={`min-h-[36px] rounded-md px-3.5 text-xs font-semibold transition-colors ${
                locale === 'de' ? 'bg-accent text-accent-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Deutsch
            </button>
            <button
              type="button"
              onClick={() => onChangeLocale('en')}
              className={`min-h-[36px] rounded-md px-3.5 text-xs font-semibold transition-colors ${
                locale === 'en' ? 'bg-accent text-accent-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              English
            </button>
          </div>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-ink">{t.account.themeLabel}</h2>
            <p className="text-xs text-ink-muted">
              {theme === 'light' ? t.account.themeLight : t.account.themeDark}
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-hairline bg-canvas p-1">
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                theme === 'light' ? 'bg-accent text-accent-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.account.themeLight}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                theme === 'dark' ? 'bg-accent text-accent-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.account.themeDark}</span>
            </button>
          </div>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5 max-w-md">
            <h2 className="text-sm font-semibold text-ink">{t.account.symbolsLabel}</h2>
            <p className="text-xs text-ink-muted leading-relaxed">{t.account.symbolsDesc}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={highContrastSymbols}
            onClick={onToggleHighContrast}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
              highContrastSymbols
                ? 'border-accent bg-accent'
                : 'border-hairline bg-surface-muted'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-surface shadow-xs transition-transform ${
                highContrastSymbols ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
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
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-hairline bg-canvas px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted transition-colors whitespace-nowrap"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{t.common.signOut}</span>
        </button>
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
        <button
          type="button"
          onClick={() => setShowDeleteModal(true)}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-danger/50 bg-danger/10 px-4 py-2 text-sm font-semibold text-danger hover:bg-danger hover:text-white transition-colors"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          <span>{t.account.deleteAccountBtn}</span>
        </button>
      </section>

      {showDeleteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          onClick={() => setShowDeleteModal(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-hairline bg-surface p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <h3 id="delete-account-title" className="font-display text-xl font-semibold text-ink">
                {t.account.deleteModalTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted"
                aria-label={t.common.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm text-ink-muted leading-relaxed">{t.account.deleteModalBody}</p>
            <div>
              <label htmlFor="delete-confirm-word" className="block text-xs font-semibold text-ink mb-1.5">
                {t.account.deleteModalConfirmLabel}
              </label>
              <input
                id="delete-confirm-word"
                type="text"
                value={confirmWord}
                onChange={(e) => setConfirmWord(e.target.value)}
                placeholder={t.account.deleteConfirmWord}
                className="w-full min-h-[42px] rounded-lg border border-hairline bg-canvas px-3 text-sm font-mono text-ink focus-visible:outline-2 focus-visible:outline-danger"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="min-h-[42px] rounded-lg border border-hairline bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={!canConfirmDelete || deleting}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[42px] rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {deleting ? t.account.deleting : t.account.deleteModalAction}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
