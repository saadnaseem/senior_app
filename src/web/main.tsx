import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/atkinson-hyperlegible-mono';
import './styles.css';
import { App } from './App';
import { registerWorker } from './push';
import { applyPrefs } from './prefs';
import { prefetch } from './api';

// 001 FR-050, FR-051: this phone's text size and light/dark, before the first screen draws.
applyPrefs();

// 003 FR-222: Today is what most launches open, so ask for its data alongside "who am I"
// instead of after it. Today then shares this request, or draws its answer at once.
if (location.pathname === '/') prefetch('/api/today');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerWorker();
