import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/atkinson-hyperlegible-mono';
import './styles.css';
import { App, startRoute } from './App';
import { registerWorker } from './push';
import { applyPrefs } from './prefs';

// 001 FR-050, FR-051: this phone's text size and light/dark, before the first screen draws.
applyPrefs();

// 003 FR-222, NFR-205: start the opened screen's file and data alongside "who am I".
startRoute(location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerWorker();
