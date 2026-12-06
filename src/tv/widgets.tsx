// Shared TV controls: an on-screen keyboard for text boxes (a remote has no keys to
// type with), option menus, and the hold-OK menu.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { setTextSink, useLayerFocus, useTvKeys } from './focus';

/** A full-screen overlay that holds focus until it closes; Back closes it. */
export function Overlay({ onClose, className, children }: { onClose: () => void; className?: string; children: ReactNode }) {
  const ref = useLayerFocus<HTMLDivElement>();
  useTvKeys((k) => {
    if (k === 'back') {
      onClose();
      return true;
    }
  });
  return (
    <div ref={ref} className={`tv-overlay ${className ?? ''}`} data-tv-layer="">
      {children}
    </div>
  );
}

/** Choices in a column, like a tvOS action sheet. */
export function Menu({ title, options, onClose }: { title?: string; options: { label: string; danger?: boolean; onSelect: () => void }[]; onClose: () => void }) {
  return (
    <Overlay onClose={onClose} className="tv-menu-overlay">
      <div className="tv-menu">
        {title && <div className="tv-menu-title">{title}</div>}
        {options.map((o, i) => (
          <button key={i} data-tv="" className={o.danger ? 'tv-menu-item danger' : 'tv-menu-item'} onClick={() => { onClose(); o.onSelect(); }}>
            {o.label}
          </button>
        ))}
        <button data-tv="" className="tv-menu-item cancel" onClick={onClose}>Cancel</button>
      </div>
    </Overlay>
  );
}

const LETTERS = ['abcdefghijklm', 'nopqrstuvwxyz'];
const DIGITS = ['1234567890', '.-_@:/?=&%'];
const SYMBOLS = ['!#$*+~^|\\', '()[]{}<>,;\'"'];

/** Typing with the remote: a grid of keys. A real keyboard types too. */
function Keyboard({ label, initial, secret, onDone, onClose }: { label: string; initial: string; secret?: boolean; onDone: (v: string) => void; onClose: () => void }) {
  const [value, setValue] = useState(initial);
  const [upper, setUpper] = useState(false);
  const [symbols, setSymbols] = useState(false);
  const rows = [...(symbols ? SYMBOLS : LETTERS.map((r) => (upper ? r.toUpperCase() : r))), ...(symbols ? [] : DIGITS)];
  const add = (c: string) => setValue((v) => v + c);
  const valueRef = useRef(value);
  valueRef.current = value;
  // A real keyboard types in too. Backspace deletes, or goes back when there's nothing
  // left to delete (some IR receivers send Backspace for the remote's Back button).
  useEffect(() => {
    setTextSink((k) => {
      if (k === 'Backspace') {
        if (!valueRef.current) return false;
        setValue((v) => v.slice(0, -1));
        return true;
      }
      add(k);
      return true;
    });
    return () => setTextSink(null);
  }, []);
  return (
    <Overlay onClose={onClose} className="tv-keyboard-overlay">
      <div className="tv-keyboard">
        <div className="tv-keyboard-label">{label}</div>
        <div className="tv-keyboard-value">{secret ? '•'.repeat(value.length) : value}<span className="tv-caret" /></div>
        <div className="tv-keys">
          {rows.map((row, r) => (
            <div key={r} className="tv-key-row">
              {[...row].map((c, i) => (
                <button key={c} data-tv="" {...(r === 0 && i === 0 ? { 'data-tv-first': '' } : {})} className="tv-key" onClick={() => add(c)}>{c}</button>
              ))}
            </div>
          ))}
          <div className="tv-key-row">
            {!symbols && <button data-tv="" className={upper ? 'tv-key wide on' : 'tv-key wide'} onClick={() => setUpper(!upper)}>⇧ Shift</button>}
            <button data-tv="" className="tv-key wide" onClick={() => setSymbols(!symbols)}>{symbols ? 'abc' : '#+='}</button>
            <button data-tv="" className="tv-key space" onClick={() => add(' ')}>Space</button>
            <button data-tv="" className="tv-key wide" onClick={() => setValue((v) => v.slice(0, -1))}>⌫ Delete</button>
            <button data-tv="" className="tv-key wide" onClick={() => setValue('')}>Clear</button>
            <button data-tv="" className="tv-key wide done" onClick={() => onDone(value)}>Done</button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

/** A text box: selecting it opens the keyboard. */
export function TvField({ label, value, placeholder, secret, onChange }: { label: string; value: string; placeholder?: string; secret?: boolean; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button data-tv="" className="tv-row tv-field" onClick={() => setOpen(true)}>
        <span>{label}</span>
        <span className={value ? 'tv-row-value' : 'tv-row-value muted'}>{value ? (secret ? '•'.repeat(Math.min(value.length, 16)) : value) : placeholder}</span>
      </button>
      {open && (
        <Keyboard label={label} initial={value} secret={secret} onClose={() => setOpen(false)} onDone={(v) => { onChange(v); setOpen(false); }} />
      )}
    </>
  );
}

/** An on/off setting row. */
export function TvToggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button data-tv="" className="tv-row" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>{label}</span>
      <span className="tv-row-value">{on ? 'On' : 'Off'}</span>
    </button>
  );
}

/** A setting with a list of choices, opened as a menu. */
export function TvPicker({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button data-tv="" className="tv-row" onClick={() => setOpen(true)}>
        <span>{label}</span>
        <span className="tv-row-value">{options.find((o) => o.value === value)?.label ?? value} ›</span>
      </button>
      {open && (
        <Menu title={label} onClose={() => setOpen(false)} options={options.map((o) => ({ label: (o.value === value ? '✓ ' : '') + o.label, onSelect: () => onChange(o.value) }))} />
      )}
    </>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="tv-spinner-wrap">
      <div className="tv-spinner" />
      {label && <span className="muted">{label}</span>}
    </div>
  );
}
