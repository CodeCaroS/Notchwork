import { useCallback, useEffect, useState } from 'react';
import { measureBaseline } from '../lib/baseline.ts';

/**
 * The font of the dotted journal pages. Caroline asked for serif choices here
 * because they read closer to handwriting, so these pages may leave pencil's
 * one-sans rule; the rest of the interface keeps the joinery font. Only fonts
 * that ship with the operating systems, nothing to download.
 */
export const PAGE_FONTS = ['sans', 'classic', 'book'] as const;
export type PageFont = (typeof PAGE_FONTS)[number];

const KEY = 'notchwork_page_font';
const EVENT = 'notchwork:page-font';

function read(): PageFont {
  try {
    const v = window.localStorage.getItem(KEY);
    return (PAGE_FONTS as readonly string[]).includes(v ?? '') ? (v as PageFont) : 'sans';
  } catch {
    return 'sans';
  }
}

/** Puts the stored page font on <html> and lines the dot grid up with it again. */
export function applyPageFont(font: PageFont = read()): void {
  document.documentElement.dataset.pageFont = font;
  void document.fonts.ready.then(measureBaseline);
}

/** The page font, stored per device like the dot grid. */
export function usePageFont(): [PageFont, (next: PageFont) => void] {
  const [font, setFont] = useState(read);

  useEffect(() => {
    const sync = () => setFont(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const update = useCallback((next: PageFont) => {
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Storage blocked: still switch for this session.
    }
    setFont(next);
    applyPageFont(next);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [font, update];
}
