import { useEffect, useState, type ReactNode } from 'react';
import { fetchGameStats, fetchRoster, type Athlete, type GameStats, type RosterGroup, type TeamStat } from '../gameinfo';
import { useStreamPrefs } from '../prefs';
import { load, saveQuietly } from '../sources/store';
import type { SportEvent, Team } from '../types';

const TAB_KEY = 'fh.gameTab.v1';

type Tab = 'sources' | 'stats' | 'roster';
const REFRESH_MS = 60_000;

/** Jersey number in the team's color, or the player's photo when there is one. */
function Face({ athlete, team, size = 36 }: { athlete: Athlete; team: Team; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (athlete.photo && !broken) {
    return <img className="face" src={athlete.photo} alt="" width={size} height={size} loading="lazy" onError={() => setBroken(true)} style={{ background: team.accent }} />;
  }
  return (
    <span className="face num" style={{ background: team.accent, width: size, height: size, fontSize: Math.round(size * 0.45) }}>
      {athlete.jersey ?? athlete.name.slice(0, 1)}
    </span>
  );
}

function TeamDot({ team }: { team: Team }) {
  return <span className="team-dot" style={{ background: team.accent }} />;
}

function CompareRow({ s, away, home }: { s: TeamStat; away: Team; home: Team }) {
  const max = Math.max(s.awayN, s.homeN) || 1;
  const awayWins = s.lowerBetter ? s.awayN < s.homeN : s.awayN > s.homeN;
  const homeWins = s.lowerBetter ? s.homeN < s.awayN : s.homeN > s.awayN;
  return (
    <div className="compare">
      <div className="compare-nums">
        <span className={awayWins ? 'win' : ''}>{s.away}</span>
        <span className="muted small">{s.label}</span>
        <span className={homeWins ? 'win' : ''}>{s.home}</span>
      </div>
      <div className="compare-bars">
        <div className="bar-track end"><div style={{ width: `${(s.awayN / max) * 100}%`, background: away.accent }} /></div>
        <div className="bar-track"><div style={{ width: `${(s.homeN / max) * 100}%`, background: home.accent }} /></div>
      </div>
    </div>
  );
}

function BoxScore({ stats, ev }: { stats: GameStats; ev: SportEvent }) {
  const [which, setWhich] = useState(0);
  const side = stats.box[which];
  return (
    <div className="stack-sm">
      <TeamSwitch ev={ev} value={which} onChange={setWhich} />
      {side.categories.length === 0 && <p className="muted small">No player stats yet.</p>}
      {side.categories.map((c) => (
        <div key={c.name} className="box-table">
          <table>
            <thead>
              <tr><th>{c.name}</th>{c.labels.map((l, i) => <th key={i}>{l}</th>)}</tr>
            </thead>
            <tbody>
              {c.rows.map((r, i) => (
                <tr key={i}>
                  <td>{r.athlete.name}{r.athlete.position && <span className="muted"> {r.athlete.position}</span>}</td>
                  {r.stats.map((v, j) => <td key={j}>{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function TeamSwitch({ ev, value, onChange }: { ev: SportEvent; value: number; onChange: (i: number) => void }) {
  return (
    <div className="team-switch">
      {[ev.away!, ev.home!].map((t, i) => (
        <button key={t.id} className={value === i ? 'on' : ''} aria-pressed={value === i} onClick={() => onChange(i)}>
          <TeamDot team={t} />{t.shortName}
        </button>
      ))}
    </div>
  );
}

function StatsPanel({ ev }: { ev: SportEvent }) {
  const [stats, setStats] = useState<GameStats | null>(null);
  const [error, setError] = useState('');
  const [fullBox, setFullBox] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => fetchGameStats(ev).then((s) => alive && (setStats(s), setError('')), (e: Error) => alive && setError(e.message));
    load();
    const timer = ev.state === 'in' ? setInterval(load, REFRESH_MS) : undefined;
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [ev]);

  if (error && !stats) return <p className="error-text small">{error}</p>;
  if (!stats) return <p className="muted small">Loading stats…</p>;
  if (ev.state === 'pre' && !stats.teamStats.length) return <p className="muted small">Stats appear here once the game starts.</p>;

  const away = ev.away!;
  const home = ev.home!;
  const totals = stats.lines.map((l) => Number(l.total));
  return (
    <div className="stats">
      {stats.periodLabels.length > 0 && (
        <div className="linescore" style={{ gridTemplateColumns: `minmax(0, 1fr) repeat(${stats.periodLabels.length + 1}, minmax(30px, auto))` }}>
          <span className="muted small">{ev.state === 'post' ? 'Final' : ev.clock}</span>
          {stats.periodLabels.map((p) => <span key={p} className="muted small center">{p}</span>)}
          <span className="muted small center">T</span>
          {stats.lines.map((l, i) => (
            <div key={l.team.id} className="linescore-row">
              <span className="linescore-team"><TeamDot team={l.team} />{l.team.shortName}</span>
              {stats.periodLabels.map((_, j) => <span key={j} className="center">{l.periods[j] ?? ''}</span>)}
              <span className={totals[i] >= totals[1 - i] ? 'linescore-total' : 'linescore-total behind'}>{l.total}</span>
            </div>
          ))}
        </div>
      )}

      {stats.teamStats.length > 0 && (
        <div className="stack-sm">
          <div className="compare-head"><span>{away.abbr}</span><span>Team stats</span><span>{home.abbr}</span></div>
          {stats.teamStats.map((s) => <CompareRow key={s.label} s={s} away={away} home={home} />)}
        </div>
      )}

      {stats.leaders.length > 0 && (
        <div className="stack-sm">
          <span className="field-label">Game leaders</span>
          {stats.leaders.map((row) => (
            <div key={row.category} className="leader-card">
              <span className="muted small">{row.category}</span>
              <div className="leader-pair">
                {([['away', away], ['home', home]] as const).map(([which, team]) => {
                  const l = row[which];
                  return l ? (
                    <div key={which} className="leader">
                      <Face athlete={l.athlete} team={team} size={34} />
                      <span className="stack-xs"><span className="leader-name truncate">{l.athlete.name}</span><span className="small">{l.line}</span></span>
                    </div>
                  ) : <span key={which} className="muted small">—</span>;
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {stats.box.some((b) => b.categories.length) && (
        <>
          <button className="btn-outline" style={{ alignSelf: 'flex-start' }} onClick={() => setFullBox(!fullBox)}>
            {fullBox ? 'Hide box score' : 'Full box score'}
          </button>
          {fullBox && <BoxScore stats={stats} ev={ev} />}
        </>
      )}
      {!stats.teamStats.length && !stats.leaders.length && !stats.box.some((b) => b.categories.length) && (
        <p className="muted small">ESPN doesn't have detailed stats for this game.</p>
      )}
    </div>
  );
}

function RosterPanel({ ev }: { ev: SportEvent }) {
  const [which, setWhich] = useState(0);
  const [groups, setGroups] = useState<RosterGroup[] | null>(null);
  const [group, setGroup] = useState('');
  const [error, setError] = useState('');
  const team = which === 0 ? ev.away! : ev.home!;

  useEffect(() => {
    let alive = true;
    setGroups(null);
    setError('');
    fetchRoster(ev, team).then(
      (g) => alive && (setGroups(g), setGroup((cur) => (g.some((x) => x.name === cur) ? cur : g[0]?.name ?? ''))),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [ev, team]);

  const shown = groups?.find((g) => g.name === group) ?? groups?.[0];
  return (
    <div className="stack-sm">
      <TeamSwitch ev={ev} value={which} onChange={setWhich} />
      {error && <p className="error-text small">{error}</p>}
      {!groups && !error && <p className="muted small">Loading roster…</p>}
      {groups && groups.length > 1 && (
        <div className="chips tight">
          {groups.map((g) => (
            <button key={g.name} className={g.name === shown?.name ? 'chip on' : 'chip'} aria-pressed={g.name === shown?.name} onClick={() => setGroup(g.name)}>
              {g.name}
            </button>
          ))}
        </div>
      )}
      {groups && groups.length === 0 && <p className="muted small">ESPN doesn't list a roster for this team.</p>}
      {shown?.athletes.map((a, i) => (
        <div key={`${a.name}${i}`} className="roster-row">
          <Face athlete={a} team={team} />
          <span className="stack-xs grow">
            <span className="source-name">{a.name}{a.jersey && a.photo && <span className="muted"> #{a.jersey}</span>}</span>
            <span className="muted small">{a.position}</span>
          </span>
          {a.status && <span className={/out|reserve|suspend/i.test(a.status) ? 'status-tag out' : 'status-tag'}>{a.status}</span>}
        </div>
      ))}
    </div>
  );
}

/**
 * The game page's side panel: the stream sources, then live stats and both rosters
 * for games between two teams. Stats follow the scores switch, to avoid spoilers.
 */
export function GameTabs({ ev, scores, sources }: { ev: SportEvent; scores: boolean; sources: ReactNode | null }) {
  const hasTeams = !!(ev.away?.id && ev.home?.id);
  const { autoSelect } = useStreamPrefs();
  // Opens on the tab used last, except that without auto-select you need to pick
  // a stream, so it always opens on Sources.
  const [tab, setTabState] = useState<Tab>(() => {
    const last = load<Tab>(TAB_KEY, 'sources');
    if (!sources) return last === 'roster' ? 'roster' : 'stats';
    return autoSelect && hasTeams && (last === 'stats' || last === 'roster') ? last : 'sources';
  });
  const setTab = (next: Tab) => {
    setTabState(next);
    saveQuietly(TAB_KEY, next);
  };
  const [revealed, setRevealed] = useState(false);
  const tabs: [Tab, string][] = (hasTeams ? [['sources', 'Sources'], ['stats', 'Stats'], ['roster', 'Roster']] : [['sources', 'Sources']] as [Tab, string][])
    .filter(([key]) => sources || key !== 'sources') as [Tab, string][];
  if (!sources && !hasTeams) return <p className="muted">Stats and rosters are only kept for games between two teams.</p>;

  return (
    <>
      {tabs.length === 1 && <h2 className="side-title">Sources</h2>}
      {tabs.length > 1 && (
        <div className="tabs" role="tablist" aria-label="Game panel">
          {tabs.map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'tab on' : 'tab'} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {tab === 'sources' && sources}
      {tab === 'stats' && hasTeams && (scores || revealed ? (
        <StatsPanel ev={ev} />
      ) : (
        <div className="hidden-stats">
          <span className="source-name">Stats are hidden</span>
          <span className="muted small">Scores are switched off to avoid spoilers, so live stats are hidden too.</span>
          <button className="btn-outline" onClick={() => setRevealed(true)}>Show stats for this game</button>
        </div>
      ))}
      {tab === 'roster' && hasTeams && <RosterPanel ev={ev} />}
    </>
  );
}

/**
 * Stats and Roster drawn over the video in full screen (like the Apple TV's
 * swipe-down panel), on a dark layer so white text stays readable.
 */
export function FullscreenGamePanel({ ev, scores, onClose }: { ev: SportEvent; scores: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<'stats' | 'roster'>(() => (load<Tab>(TAB_KEY, 'stats') === 'roster' ? 'roster' : 'stats'));
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="fs-panel" role="dialog" aria-label="Stats and roster">
      <div className="fs-panel-head">
        <div className="tabs fs-tabs" role="tablist">
          {(['stats', 'roster'] as const).map((key) => (
            <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'tab on' : 'tab'} onClick={() => setTab(key)}>
              {key === 'stats' ? 'Stats' : 'Roster'}
            </button>
          ))}
        </div>
        <button className="fs-close" aria-label="Close" onClick={onClose}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <div className="fs-panel-body">
        {tab === 'stats' && (scores || revealed ? (
          <StatsPanel ev={ev} />
        ) : (
          <div className="hidden-stats">
            <span className="source-name">Stats are hidden</span>
            <span className="muted small">Scores are switched off to avoid spoilers, so live stats are hidden too.</span>
            <button className="btn-outline" onClick={() => setRevealed(true)}>Show stats for this game</button>
          </div>
        ))}
        {tab === 'roster' && <RosterPanel ev={ev} />}
      </div>
    </div>
  );
}
