import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {applyPageFont} from './hooks/usePageFont.ts';
import {watchForInstallPrompt} from './hooks/usePWAInstall.ts';
import './index.css';

watchForInstallPrompt();

createRoot(document.getElementById('root')!).render(<App />);

// Set the chosen page font and, once fonts are ready, put the dot grid on the real text baseline.
applyPageFont();
