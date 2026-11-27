import { signOut, useMe } from './account';
import { Admin } from './pages/Admin';
import { Cast } from './pages/Cast';
import { Channels } from './pages/Channels';
import { Home } from './pages/Home';
import { Multiview } from './pages/Multiview';
import { Sources } from './pages/Sources';
import { Watch } from './pages/Watch';
import { useRoute } from './router';
import { WEB } from './web';

function Page() {
  const { path: [page, a, b], query } = useRoute();
  if (page === 'watch' && a && b) return <Watch key={`${a}:${b}`} leagueKey={a} id={b} />;
  if (page === 'cast' && query.get('src')) return <Cast src={query.get('src')!} title={query.get('title') ?? ''} />;
  if (page === 'sources') return <Sources />;
  if (page === 'channels') return <Channels />;
  if (page === 'multiview') return <Multiview />;
  if (page === 'admin') return <Admin />;
  return <Home />;
}

const NAV: { key: string; label: string; href: string; icon: string }[] = [
  { key: '', label: 'Schedule', href: '#/', icon: 'M4 6h16M4 12h16M4 18h10' },
  { key: 'multiview', label: 'Multi-view', href: '#/multiview', icon: 'M3 4h8v7H3zM13 4h8v7h-8zM3 13h8v7H3zM13 13h8v7h-8z' },
  { key: 'channels', label: 'Channels', href: '#/channels', icon: 'M3 7h18v12H3zM8 3l4 4 4-4' },
  { key: 'sources', label: 'Sources', href: '#/sources', icon: 'M4 7h10M18 7h2M4 17h2M10 17h10' },
];
const ADMIN_ICON = 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z';

function Badge({ n }: { n?: number }) {
  return n ? <span className="badge" aria-label={`${n} waiting`}>{n}</span> : null;
}

export function App() {
  const { path: [page = ''] } = useRoute();
  const me = useMe();
  const admin = WEB && me.role === 'admin';
  const current = page === 'watch' ? '' : page;
  const items = admin ? [...NAV, { key: 'admin', label: 'Admin', href: '#/admin', icon: ADMIN_ICON }] : NAV;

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
          {WEB && <button className="nav account-btn" onClick={() => void signOut()} title="Sign out">{me.username} · Sign out</button>}
        </nav>
        {WEB && <button className="mobile-signout" onClick={() => void signOut()}>Sign out</button>}
      </header>
      <Page />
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
    </>
  );
}
