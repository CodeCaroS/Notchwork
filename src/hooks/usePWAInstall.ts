import { useSyncExternalStore } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// The browser offers installation once, soon after the page has loaded and long
// before the account page is open. So this listens from the start (main.tsx).
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function update(prompt: BeforeInstallPromptEvent | null, isInstalled = installed) {
  deferredPrompt = prompt;
  installed = isInstalled;
  listeners.forEach((listener) => listener());
}

export function watchForInstallPrompt() {
  installed =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    update(e as BeforeInstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => update(null, true));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const isIOS = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent);

/** Asks the browser to install the app. An offer can be used only once. */
async function install() {
  const prompt = deferredPrompt;
  if (!prompt) return;
  update(null);
  await prompt.prompt();
}

export function usePWAInstall() {
  const prompt = useSyncExternalStore(subscribe, () => deferredPrompt);
  const isInstalled = useSyncExternalStore(subscribe, () => installed);
  return { isInstallable: Boolean(prompt), isInstalled, isIOS: isIOS(), install };
}
