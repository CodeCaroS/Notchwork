import { useCallback, useEffect, useState } from 'react';

const KEY = 'notchwork_dot_grid';
const EVENT = 'notchwork:dot-grid';

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Whether pages show the notebook dot grid. Stored per device, on by default. */
export function useDotGrid(): [boolean, (next: boolean) => void] {
  const [enabled, setEnabled] = useState(read);

  useEffect(() => {
    const sync = () => setEnabled(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const update = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(KEY, next ? 'on' : 'off');
    } catch {
      // Storage blocked: still switch for this session.
    }
    setEnabled(next);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [enabled, update];
}
