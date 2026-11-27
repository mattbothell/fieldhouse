import { Cast } from './pages/Cast';
import { Channels } from './pages/Channels';
import { Home } from './pages/Home';
import { Multiview } from './pages/Multiview';
import { Sources } from './pages/Sources';
import { Watch } from './pages/Watch';
import { useRoute } from './router';

function Page() {
  const { path: [page, a, b], query } = useRoute();
  if (page === 'watch' && a && b) return <Watch key={`${a}:${b}`} leagueKey={a} id={b} />;
  if (page === 'cast' && query.get('src')) return <Cast src={query.get('src')!} title={query.get('title') ?? ''} />;
  if (page === 'sources') return <Sources />;
  if (page === 'channels') return <Channels />;
  if (page === 'multiview') return <Multiview />;
  return <Home />;
}

export function App() {
  const { path: [page] } = useRoute();
  return (
    <>
      <header className="topbar">
        <a href="#/" className="brand">
          <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><rect x="1" y="1" width="28" height="28" rx="7" fill="#4CC9F0" /><path d="M9 21 L21 9" stroke="#0B0E13" strokeWidth="3" strokeLinecap="round" /></svg>
          <span className="brand-name">FIELDHOUSE</span>
        </a>
        <nav className="row-tight">
          <a href="#/" className={!page ? 'nav on' : 'nav'}>Schedule</a>
          <a href="#/multiview" className={page === 'multiview' ? 'nav on' : 'nav'}>Multi-view</a>
          <a href="#/channels" className={page === 'channels' ? 'nav on' : 'nav'}>Channels</a>
          <a href="#/sources" className={page === 'sources' ? 'nav on' : 'nav'}>Sources</a>
        </nav>
      </header>
      <Page />
    </>
  );
}
