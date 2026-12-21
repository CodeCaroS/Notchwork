/**
 * Measures where the text baseline sits in a line of page text with the page
 * font this device actually renders, and stores it on <html>: --nw-base for the
 * 24 px daily pages, --nw-base-s for the 18 px month calendar. The notebook
 * pages put their dot rows there, so letters stand on the dots on every
 * platform (Segoe UI, SF Rounded and Roboto differ by a pixel or two).
 */
function baselineIn(lineHeight: number): number | null {
  const probe = document.createElement('div');
  probe.style.cssText = `position:absolute;visibility:hidden;inset-inline-start:-9999px;font-size:1rem;line-height:${lineHeight}px;font-family:var(--nw-page-font)`;
  probe.textContent = 'Hg';
  const mark = document.createElement('span');
  mark.style.cssText = 'display:inline-block;inline-size:0;block-size:0;vertical-align:baseline';
  probe.append(mark);
  document.body.append(probe);
  const offset = mark.getBoundingClientRect().top - probe.getBoundingClientRect().top;
  probe.remove();
  return offset > 0 && offset < lineHeight ? Math.round(offset) : null;
}

export function measureBaseline(): void {
  const root = document.documentElement.style;
  const base = baselineIn(24);
  const small = baselineIn(18);
  if (base !== null) root.setProperty('--nw-base', `${base}px`);
  if (small !== null) root.setProperty('--nw-base-s', `${small}px`);
}
