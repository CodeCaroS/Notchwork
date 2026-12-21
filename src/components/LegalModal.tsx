import type { Locale } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { Sheet } from './Sheet.tsx';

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
    <Sheet id="legal" title={title} closeLabel={t.common.close} onClose={onClose} className="nw-sheet-wide">
      <div className="space-y-6">
        {sections.map((section) => (
          <section key={section.heading} className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">{section.heading}</h3>
            <p className="text-sm text-ink-muted leading-relaxed whitespace-pre-line max-w-[68ch]">
              {section.body}
            </p>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
