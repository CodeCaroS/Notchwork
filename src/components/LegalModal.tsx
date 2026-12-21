import { X } from 'lucide-react';
import type { Locale } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';

export type LegalDocType = 'imprint' | 'privacy';

interface LegalModalProps {
  locale: Locale;
  doc: LegalDocType;
  onClose: () => void;
}

export function LegalModal({ locale, doc, onClose }: LegalModalProps) {
  const t = getTranslations(locale);
  const title = doc === 'imprint' ? t.legal.imprintTitle : t.legal.privacyTitle;
  const sections = doc === 'imprint' ? t.legal.imprintSections : t.legal.privacySections;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl border border-hairline bg-surface"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-hairline px-6 py-4">
          <h2 id="legal-modal-title" className="font-display text-xl font-semibold text-ink">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
            aria-label={t.common.close}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-6 space-y-6">
          {sections.map((section) => (
            <section key={section.heading} className="space-y-2">
              <h3 className="text-sm font-semibold text-ink">{section.heading}</h3>
              <p className="text-sm text-ink-muted leading-relaxed whitespace-pre-line max-w-[68ch]">
                {section.body}
              </p>
            </section>
          ))}
        </div>

        <div className="flex justify-end border-t border-hairline px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover transition-colors"
          >
            {t.common.close}
          </button>
        </div>
      </div>
    </div>
  );
}
