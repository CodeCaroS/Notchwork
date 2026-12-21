import { useEffect, useState } from 'react';
import { Apple, BookOpen, Moon, Sun } from 'lucide-react';
import type { Locale, ThemeMode } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { signInWith, type SocialProvider } from '../lib/auth-client.ts';
import { Button, StatusMessage } from '@codecaros/joinery-react';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import type { LegalDocType } from './LegalModal.tsx';

const HERO_IMAGE = '/src/assets/images/notchwork_joinery_desk_1797819573929.jpg';

interface AuthScreenProps {
  locale: Locale;
  theme: ThemeMode;
  onChangeLocale: (next: Locale) => void;
  onToggleTheme: () => void;
  onOpenLegal: (doc: LegalDocType) => void;
}

export function AuthScreen({
  locale,
  theme,
  onChangeLocale,
  onToggleTheme,
  onOpenLegal,
}: AuthScreenProps) {
  const t = getTranslations(locale);
  const [providers, setProviders] = useState<Record<SocialProvider, boolean> | null>(null);
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const [message, setMessage] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    fetch('/api/auth-providers')
      .then((res) => (res.ok ? res.json() : { google: false, apple: false }))
      .then((data: Record<SocialProvider, boolean>) => setProviders(data))
      .catch(() => setProviders({ google: false, apple: false }));
  }, []);

  // Redirects to Google or Apple; the server sets the session cookie on return.
  const handleSignIn = async (provider: SocialProvider) => {
    setMessage(null);
    setBusy(provider);
    try {
      const { error } = await signInWith(provider);
      if (error) {
        setMessage({
          kind: 'error',
          text: error.status === 429 ? t.auth.rateLimited : t.auth.signInFailed,
        });
        setBusy(null);
      }
    } catch {
      setMessage({ kind: 'error', text: t.auth.signInFailed });
      setBusy(null);
    }
  };

  const noProviders = providers !== null && !providers.google && !providers.apple;

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Clean 3-zone top bar */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <span className="font-display text-xl font-semibold tracking-tight text-ink whitespace-nowrap shrink-0">
            {t.brand}
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-ink-muted">
            <button
              type="button"
              onClick={() => onOpenLegal('imprint')}
              className="hover:text-ink transition-colors whitespace-nowrap shrink-0"
            >
              {t.auth.legalImprint}
            </button>
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className="hover:text-ink transition-colors whitespace-nowrap shrink-0"
            >
              {t.auth.legalPrivacy}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center rounded-lg border border-hairline bg-surface p-0.5">
              <button
                type="button"
                onClick={() => onChangeLocale('de')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  locale === 'de'
                    ? 'bg-accent text-accent-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                DE
              </button>
              <button
                type="button"
                onClick={() => onChangeLocale('en')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  locale === 'en'
                    ? 'bg-accent text-accent-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                EN
              </button>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink transition-colors"
              aria-label={theme === 'dark' ? t.account.themeLight : t.account.themeDark}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main split hero */}
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-16">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
          {/* Left column: Headline + Sign-In */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-ink leading-[1.12]">
              {t.auth.headline}
            </h1>
            <p className="mt-5 text-base text-ink-muted leading-relaxed max-w-[54ch]">
              {t.auth.subheadline}
            </p>

            {/* Sign-in panel */}
            <div className="mt-8 rounded-xl border border-hairline bg-surface p-6 max-w-md">
              {message && (
                <StatusMessage tone={message.kind === 'error' ? 'error' : 'info'} className="mb-4">
                  {message.text}
                </StatusMessage>
              )}

              <div className="space-y-3">
                {providers?.google && (
                  <Button
                    className="w-full"
                    loading={busy === 'google'}
                    disabled={busy !== null && busy !== 'google'}
                    onClick={() => void handleSignIn('google')}
                  >
                    {t.auth.googleCta}
                  </Button>
                )}
                {providers?.apple && (
                  <Button
                    variant="secondary"
                    className="w-full"
                    loading={busy === 'apple'}
                    disabled={busy !== null && busy !== 'apple'}
                    onClick={() => void handleSignIn('apple')}
                  >
                    <Apple className="inline h-5 w-5 align-[-4px] mr-2" aria-hidden="true" />
                    {t.auth.appleCta}
                  </Button>
                )}
                {providers === null && <p className="text-sm text-ink-muted">{t.common.loading}</p>}
                {noProviders && (
                  <p role="status" className="text-sm text-ink-muted leading-relaxed">
                    {t.auth.noProviders}
                  </p>
                )}
              </div>

              <p className="mt-4 text-xs text-ink-muted leading-relaxed">{t.auth.providersNote}</p>
            </div>

            <div className="mt-5">
              <PWAInstallButton locale={locale} />
            </div>
          </div>

          {/* Right column: Editorial joinery photograph */}
          <div className="lg:col-span-6 flex">
            <div className="relative w-full overflow-hidden rounded-xl border border-hairline bg-surface-muted min-h-[280px] lg:min-h-[460px]">
              {!imgFailed ? (
                <img
                  src={HERO_IMAGE}
                  alt={t.auth.imageAlt}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="dot-paper flex h-full w-full flex-col items-center justify-center gap-3 p-8 text-center">
                  <BookOpen className="h-10 w-10 text-accent" aria-hidden="true" />
                  <p className="font-display text-2xl font-semibold text-ink">{t.brand}</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-width 3-column architectural notes strip below split */}
        <div className="mt-14 grid grid-cols-1 gap-8 border-t border-hairline pt-10 md:grid-cols-3">
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-ink">{t.auth.trust1Title}</h2>
            <p className="text-sm text-ink-muted leading-relaxed">{t.auth.trust1Text}</p>
          </div>
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-ink">{t.auth.trust2Title}</h2>
            <p className="text-sm text-ink-muted leading-relaxed">{t.auth.trust2Text}</p>
          </div>
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-ink">{t.auth.trust3Title}</h2>
            <p className="text-sm text-ink-muted leading-relaxed">{t.auth.trust3Text}</p>
          </div>
        </div>
      </main>

      <footer className="border-t border-hairline bg-canvas">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-5 text-xs text-ink-muted sm:px-6 lg:px-8">
          <span>© {new Date().getFullYear()} {t.brand}</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => onOpenLegal('imprint')}
              className="hover:text-ink underline-offset-4 hover:underline transition-colors"
            >
              {t.auth.legalImprint}
            </button>
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className="hover:text-ink underline-offset-4 hover:underline transition-colors"
            >
              {t.auth.legalPrivacy}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
