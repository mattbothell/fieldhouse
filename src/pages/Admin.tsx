import { useCallback, useEffect, useState } from 'react';
import { setPendingRequests, useMe } from '../account';
import { errorText } from '../sources/store';

interface Account {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  note: string;
  status: 'pending' | 'approved' | 'denied';
  role: 'user' | 'admin';
  eula_version: number;
  created_at: number;
  decided_at: number | null;
}

interface Acceptance {
  username: string;
  version: number;
  accepted_at: number;
  ip: string;
  country: string;
  user_agent: string;
}

type Tab = 'pending' | 'approved' | 'denied' | 'eula';

const when = (ms: number) => new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** "Safari on iPhone" from a user-agent string. */
function device(ua: string): string {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'unknown device';
  return `${browser} on ${os}`;
}

export function Admin() {
  const me = useMe();
  const [tab, setTab] = useState<Tab>('pending');
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [log, setLog] = useState<Acceptance[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [a, l] = await Promise.all([fetch('/api/admin/users'), fetch('/api/admin/eula')]);
      if (!a.ok) throw new Error(errorText(await a.text(), a.status));
      if (!l.ok) throw new Error(errorText(await l.text(), l.status));
      const list = (await a.json()) as Account[];
      setAccounts(list);
      setLog((await l.json()) as Acceptance[]);
      setPendingRequests(list.filter((x) => x.status === 'pending').length);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (me.role === 'admin') void load();
  }, [me.role, load]);

  if (me.role !== 'admin') return <main className="page"><p className="notice">This page is for the administrator.</p></main>;

  const act = async (id: number, action: 'approve' | 'deny' | 'remove') => {
    setBusy(id);
    try {
      const res = await fetch(`/api/admin/users/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) });
      if (!res.ok) throw new Error(errorText(await res.text(), res.status));
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const users = (accounts ?? []).filter((a) => a.role !== 'admin');
  const count = (s: Account['status']) => users.filter((a) => a.status === s).length;
  const tabs: [Tab, string][] = [['pending', `Requests · ${count('pending')}`], ['approved', `Approved · ${count('approved')}`], ['denied', `Denied · ${count('denied')}`], ['eula', 'Agreement log']];
  const shown = users.filter((a) => a.status === tab);

  return (
    <main className="page admin">
      <h1 className="day-title">Admin</h1>
      <div className="chips tight" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'admin-tab on' : 'admin-tab'} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {error && <p className="error-text">{error}</p>}
      {!accounts && !error && <p className="muted">Loading…</p>}

      {accounts && tab !== 'eula' && (
        <div className="stack-sm">
          {shown.length === 0 && <p className="muted">{tab === 'pending' ? 'No requests waiting.' : 'Nobody here.'}</p>}
          {shown.map((a) => (
            <div key={a.id} className="account">
              <span className="account-initials">{(a.first_name[0] ?? '') + (a.last_name[0] ?? '')}</span>
              <div className="account-info">
                <span className="source-name">{a.first_name} {a.last_name} <span className="muted">@{a.username}</span></span>
                <span className="small">
                  <a href={`mailto:${a.email}`}>{a.email}</a>
                  {' · '}
                  {a.status === 'pending' ? `Requested ${when(a.created_at)}` : `${a.status === 'approved' ? 'Approved' : 'Denied'} ${when(a.decided_at ?? a.created_at)}`}
                  {a.status === 'approved' && (a.eula_version ? ' · Accepted the agreement' : ' · Hasn\'t accepted the agreement')}
                </span>
                {a.note && <span className="muted small account-note">“{a.note}”</span>}
              </div>
              <div className="account-actions">
                {a.status !== 'approved' && <button className="btn approve" disabled={busy === a.id} onClick={() => void act(a.id, 'approve')}>Approve</button>}
                {a.status === 'pending' && <button className="btn-outline danger" disabled={busy === a.id} onClick={() => void act(a.id, 'deny')}>Deny</button>}
                {a.status === 'approved' && <button className="btn-outline danger" disabled={busy === a.id} onClick={() => void act(a.id, 'remove')}>Remove access</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {log && tab === 'eula' && (
        <div className="stack-sm">
          <p className="muted small">Every acceptance of the user agreement is recorded and kept, with the version of the text each person agreed to.</p>
          <div className="box-table">
            <table>
              <thead><tr><th>User</th><th>Agreement</th><th>Accepted</th><th>IP address</th><th>Device</th></tr></thead>
              <tbody>
                {log.length === 0 && <tr><td colSpan={5} className="muted">No acceptances yet.</td></tr>}
                {log.map((r, i) => (
                  <tr key={i}>
                    <td>{r.username}</td>
                    <td>Version {r.version}</td>
                    <td>{when(r.accepted_at)}</td>
                    <td>{r.ip}{r.country && ` (${r.country})`}</td>
                    <td title={r.user_agent}>{device(r.user_agent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <a className="btn-outline tall" href="/api/admin/eula.csv" download style={{ alignSelf: 'flex-start' }}>Download as CSV</a>
        </div>
      )}
    </main>
  );
}
