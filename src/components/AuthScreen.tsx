import { useState, type FormEvent } from 'react';
import { BookOpen, Mail, Moon, Sun } from 'lucide-react';
import type { Locale, ThemeMode } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { signInWithGoogle, requestEmailSignInLink } from '../lib/firebase.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import type { LegalDocType } from './LegalModal.tsx';

const HERO_IMAGE = '/src/assets/images/notchwork_joinery_desk_1797819573929.jpg';

interface AuthScreenProps {
  locale: Locale;
  theme: ThemeMode;
  needsEmailConfirmation: boolean;
  onChangeLocale: (next: Locale) => void;
  onToggleTheme: () => void;
  onConfirmEmailLink: (email: string) => Promise<void>;
  onOpenLegal: (doc: LegalDocType) => void;
}

export function AuthScreen({
  locale,
  theme,
  needsEmailConfirmation,
  onChangeLocale,
  onToggleTheme,
  onConfirmEmailLink,
  onOpenLegal,
}: AuthScreenProps) {
  const t = getTranslations(locale);
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [busyGoogle, setBusyGoogle] = useState(false);
  const [busyEmail, setBusyEmail] = useState(false);
  const [message, setMessage] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleGoogleSignIn = async () => {
    setMessage(null);
    setBusyGoogle(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-blocked') {
        setMessage({ kind: 'error', text: t.auth.popupBlocked });
      } else if (code !== 'auth/popup-closed-by-user') {
        setMessage({ kind: 'error', text: t.auth.signInFailed });
      }
    } finally {
      setBusyGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const trimmed = email.trim();
    if (!trimmed) return;

    setBusyEmail(true);
    try {
      if (needsEmailConfirmation) {
        await onConfirmEmailLink(trimmed);
        return;
      }

      // 1. Server-side bot honeypot & strict rate-limit guard
      const guardRes = await fetch('/api/auth/guard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed, website: honeypot }),
      });
      if (guardRes.status === 429) {
        setMessage({ kind: 'error', text: t.auth.rateLimited });
        return;
      }
      if (!guardRes.ok) {
        setMessage({ kind: 'error', text: t.auth.signInFailed });
        return;
      }

      // 2. Request Firebase passwordless email link
      await requestEmailSignInLink(trimmed);
      setMessage({ kind: 'info', text: t.auth.linkSent });
      setEmail('');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/operation-not-allowed') {
        setMessage({ kind: 'error', text: t.auth.emailNotEnabled });
      } else if (code === 'auth/too-many-requests') {
        setMessage({ kind: 'error', text: t.auth.rateLimited });
      } else {
        setMessage({ kind: 'error', text: t.auth.signInFailed });
      }
    } finally {
      setBusyEmail(false);
    }
  };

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
                <div
                  role="alert"
                  className={`mb-4 rounded-lg border px-4 py-3 text-sm leading-relaxed ${
                    message.kind === 'error'
                      ? 'border-danger/40 bg-danger/10 text-danger'
                      : 'border-accent/40 bg-accent/10 text-ink'
                  }`}
                >
                  {message.text}
                </div>
              )}

              {needsEmailConfirmation ? (
                <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-4">
                  <p className="text-sm text-ink-muted">{t.auth.confirmEmailPrompt}</p>
                  <div>
                    <label htmlFor="confirm-email" className="block text-sm font-semibold text-ink mb-1.5">
                      {t.auth.emailLabel}
                    </label>
                    <input
                      id="confirm-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t.auth.emailPlaceholder}
                      className="w-full min-h-[44px] rounded-lg border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:outline-2 focus-visible:outline-accent"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyEmail}
                    className="w-full min-h-[44px] rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60 transition-colors"
                  >
                    {busyEmail ? t.auth.sending : t.auth.confirmEmailCta}
                  </button>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busyGoogle}
                    onClick={() => void handleGoogleSignIn()}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-3 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-sm bg-white text-[#1E1D1A] text-xs font-bold">
                      G
                    </span>
                    <span>{busyGoogle ? t.common.loading : t.auth.googleCta}</span>
                  </button>

                  <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
                    <span className="h-px flex-1 bg-hairline" />
                    <span>{t.auth.orDivider}</span>
                    <span className="h-px flex-1 bg-hairline" />
                  </div>

                  <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3">
                    {/* Honeypot field hidden from human users to block automated bot spam */}
                    <div className="sr-only" aria-hidden="true">
                      <label htmlFor="nw-website">Website</label>
                      <input
                        id="nw-website"
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        value={honeypot}
                        onChange={(e) => setHoneypot(e.target.value)}
                      />
                    </div>

                    <div>
                      <label htmlFor="auth-email" className="block text-xs font-semibold text-ink mb-1.5">
                        {t.auth.emailLabel}
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="auth-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder={t.auth.emailPlaceholder}
                          className="flex-1 min-h-[44px] rounded-lg border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:outline-2 focus-visible:outline-accent"
                        />
                        <button
                          type="submit"
                          disabled={busyEmail}
                          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-hairline bg-surface-muted px-4 py-2 text-sm font-semibold text-ink hover:bg-hairline/60 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Mail className="h-4 w-4" aria-hidden="true" />
                          <span>{busyEmail ? t.auth.sending : t.auth.sendLinkCta}</span>
                        </button>
                      </div>
                    </div>
                  </form>

                  <p className="mt-4 text-xs text-ink-muted leading-relaxed">
                    {t.auth.otherProvidersNote}
                  </p>
                </>
              )}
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
