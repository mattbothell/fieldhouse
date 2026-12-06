import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadMe } from './account';
import { App } from './App';
import { hydrate } from './sources/store';
import { TV } from './web';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

if (TV) {
  // The TV box app has its own screens; loaded separately so the other builds don't carry them.
  document.documentElement.classList.add('tv');
  Promise.all([import('./tv/TvApp'), import('./tv/tv.css')]).then(([{ TvApp }]) =>
    root.render(
      <StrictMode>
        <TvApp />
      </StrictMode>,
    ),
  );
} else {
  // The website loads the account and its saved data first; the Mac app starts right away.
  Promise.all([loadMe(), hydrate()]).then(
    () =>
      root.render(
        <StrictMode>
          <App />
        </StrictMode>,
      ),
    (err: Error) =>
      root.render(
        <main className="page">
          <p className="notice">{err.message} <a href="/">Reload</a></p>
        </main>,
      ),
  );
}
