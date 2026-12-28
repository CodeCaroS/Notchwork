import { describe, expect, it, vi } from 'vitest';

const target = new EventTarget();
vi.stubGlobal('window', {
  matchMedia: () => ({ matches: false }),
  navigator: { userAgent: 'test' },
  addEventListener: target.addEventListener.bind(target),
});
// The hook read outside React: the snapshot is all that matters here.
vi.mock('react', () => ({ useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot() }));

const { usePWAInstall, watchForInstallPrompt } = await import('../../src/hooks/usePWAInstall.ts');

describe('install offer', () => {
  it('is kept for a page that opens later, and used once', async () => {
    watchForInstallPrompt();
    expect(usePWAInstall().isInstallable).toBe(false);

    const prompt = vi.fn(async () => undefined);
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
    target.dispatchEvent(offer);
    expect(offer.defaultPrevented).toBe(true);
    expect(usePWAInstall().isInstallable).toBe(true);

    await usePWAInstall().install();
    expect(prompt).toHaveBeenCalledOnce();
    expect(usePWAInstall().isInstallable).toBe(false);

    target.dispatchEvent(new Event('appinstalled'));
    expect(usePWAInstall().isInstalled).toBe(true);
  });
});
