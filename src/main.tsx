import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadMe } from './account';
import { App } from './App';
import { hydrate } from './sources/store';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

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
