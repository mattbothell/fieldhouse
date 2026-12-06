import { signOut, useMe } from './account';
import { Admin } from './pages/Admin';
import { Cast } from './pages/Cast';
import { Channels } from './pages/Channels';
import { Downloads } from './pages/Downloads';
import { GamePage } from './pages/GamePage';
import { Home } from './pages/Home';
import { Sources } from './pages/Sources';
import { Watch } from './pages/Watch';
import { useRoute } from './router';
import { WEB } from './web';

function Page() {
  const { path: [page, a, b], query } = useRoute();
  // The website has no streaming: games show stats and rosters, and the apps are downloads.
  if (WEB) {
    if (page === 'watch' && a && b) return <GamePage key={`${a}:${b}`} leagueKey={a} id={b} />;
    if (page === 'download') return <Downloads />;
    if (page === 'admin') return <Admin />;
    return <Home />;
  }
  if (page === 'watch' && a && b) return <Watch key={`${a}:${b}`} leagueKey={a} id={b} />;
  if (page === 'cast' && query.get('src')) return <Cast src={query.get('src')!} title={query.get('title') ?? ''} />;
  if (page === 'sources') return <Sources />;
  if (page === 'channels') return <Channels />;
  return <Home />;
}

interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: string;
}

const SCHEDULE: NavItem = { key: '', label: 'Schedule', href: '#/', icon: 'M4 6h16M4 12h16M4 18h10' };
const APP_NAV: NavItem[] = [
  SCHEDULE,
  { key: 'channels', label: 'Channels', href: '#/channels', icon: 'M3 7h18v12H3zM8 3l4 4 4-4' },
  { key: 'sources', label: 'Sources', href: '#/sources', icon: 'M4 7h10M18 7h2M4 17h2M10 17h10' },
];
const DOWNLOAD: NavItem = { key: 'download', label: 'Download', href: '#/download', icon: 'M12 4v11M7 10l5 5 5-5M5 20h14' };
const ADMIN: NavItem = { key: 'admin', label: 'Admin', href: '#/admin', icon: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z' };

function Badge({ n }: { n?: number }) {
  return n ? <span className="badge" aria-label={`${n} waiting`}>{n}</span> : null;
}

export function App() {
  const { path: [page = ''] } = useRoute();
  const me = useMe();
  const current = page === 'watch' ? '' : page;
  const items: NavItem[] = WEB
    ? [SCHEDULE, ...(me.signedIn ? [DOWNLOAD] : []), ...(me.signedIn && me.role === 'admin' ? [ADMIN] : [])]
    : APP_NAV;

  return (
    <>
      <header className="topbar">
        <a href="#/" className="brand">
          <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><rect x="1" y="1" width="28" height="28" rx="7" fill="#4CC9F0" /><path d="M9 21 L21 9" stroke="#0B0E13" strokeWidth="3" strokeLinecap="round" /></svg>
          <span className="brand-name">FIELDHOUSE</span>
        </a>
        <nav className="row-tight top-nav">
          {items.map((n) => (
            <a key={n.key} href={n.href} className={current === n.key ? 'nav on' : 'nav'}>
              {n.label}{n.key === 'admin' && <Badge n={me.pendingRequests} />}
            </a>
          ))}
          {WEB && me.signedIn && <button className="nav account-btn" onClick={() => void signOut()} title="Sign out">{me.username} · Sign out</button>}
        </nav>
        {WEB && !me.signedIn && (
          <a className="btn login-btn" href="/login">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
            Login to download
          </a>
        )}
        {WEB && me.signedIn && <button className="mobile-signout" onClick={() => void signOut()}>Sign out</button>}
      </header>
      <Page />
      {items.length > 1 && (
        <nav className="tabbar" aria-label="Sections">
          {items.map((n) => (
            <a key={n.key} href={n.href} className={current === n.key ? 'tabbar-item on' : 'tabbar-item'}>
              <span className="tabbar-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={n.icon} /></svg>
                {n.key === 'admin' && <Badge n={me.pendingRequests} />}
              </span>
              <span>{n.label}</span>
            </a>
          ))}
        </nav>
      )}
    </>
  );
}
