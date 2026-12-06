import { useEffect, useState, type ReactNode } from 'react';
import { acceptEula, fetchEula, useMe, type Eula } from '../account';
import { WEB } from '../web';

/** The user agreement, shown before someone can add their first source. */
export function EulaDialog({ onClose }: { onClose: () => void }) {
  const [eula, setEula] = useState<Eula | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchEula().then(setEula, (e: Error) => setError(e.message));
  }, []);

  // Escape closes it, like "Not now".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const accept = async () => {
    setBusy(true);
    setError('');
    try {
      await acceptEula();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="eula-title">
        <div className="stack-xs">
          <h2 id="eula-title" className="modal-title">{WEB ? 'Before you download' : 'Before you add sources'}</h2>
          <span className="muted small">{WEB ? 'Read and accept the Fieldhouse user agreement to download the apps.' : 'Read and accept the Fieldhouse user agreement to add add-ons, IPTV logins, playlists and stream links.'}</span>
        </div>
        <div className="eula-text">
          {!eula && !error && <span className="muted">Loading…</span>}
          {eula && (
            <>
              <strong>{eula.title} · Version {eula.version} · {eula.date}</strong>
              {eula.sections.map(([head, text], i) => (
                <p key={i}><b>{i + 1}. {head}.</b> {text}</p>
              ))}
            </>
          )}
        </div>
        {eula && (
          <label className="eula-check">
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            <span>{eula.checkbox}</span>
          </label>
        )}
        {error && <p className="error-text small">{error}</p>}
        <div className="modal-actions">
          <button className="btn-outline tall" onClick={onClose}>Not now</button>
          <button className="btn" disabled={!checked || busy || !eula} onClick={() => void accept()}>{busy ? 'Saving…' : 'Accept and continue'}</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Wraps controls that add sources. Until the agreement is accepted they're disabled,
 * with a prompt to read it; `autoOpen` shows the agreement straight away.
 */
export function EulaGate({ children, autoOpen = false }: { children: ReactNode; autoOpen?: boolean }) {
  const me = useMe();
  const [open, setOpen] = useState(autoOpen && !me.eula.accepted);
  if (me.eula.accepted) return <>{children}</>;
  return (
    <>
      <div className="eula-notice">
        <span>Accept the user agreement to add sources.</span>
        <button className="btn" onClick={() => setOpen(true)}>Read the agreement</button>
      </div>
      <fieldset className="gated" disabled>{children}</fieldset>
      {open && <EulaDialog onClose={() => setOpen(false)} />}
    </>
  );
}
