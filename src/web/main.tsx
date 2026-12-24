import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/atkinson-hyperlegible-mono';
import './styles.css';
import { App, startRoute } from './App';
import { ErrorScreen } from './components/ErrorScreen';
import { takeGoogleReturn } from './google';
import { registerWorker } from './push';
import { applyPrefs } from './prefs';

// 001 FR-050, FR-051: this phone's text size and light/dark, before the first screen draws.
applyPrefs();

// 018: back from Google; from here on the address is the screen it started from.
takeGoogleReturn();

// 003 FR-222, NFR-205: start the opened screen's file and data alongside "who am I".
startRoute(location.pathname);
// NFR-209 (IMP-095): and on every move between screens (a tab, a link, Back), so the data is on
// its way before the screen draws. This runs before React hears of the move; asking twice for
// the same thing is joined, not sent twice.
window.addEventListener('popstate', () => startRoute(location.pathname));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorScreen path={location.pathname}>
      <App />
    </ErrorScreen>
  </StrictMode>,
);

registerWorker();
