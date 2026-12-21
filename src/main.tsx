import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {measureBaseline} from './lib/baseline.ts';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// Once the font is ready, put the dot grid on the real text baseline.
void document.fonts.ready.then(measureBaseline);
