// The account on the website, if signed in: who it is, whether they've accepted the
// user agreement (needed to download the apps) and, for the admin, how many account
// requests are waiting. The schedule is public, so signed out is a normal state.
// The apps have no accounts; there everything here reports full access.
import { useSyncExternalStore } from 'react';
import { WEB } from './web';

export interface Me {
  signedIn: boolean;
  username: string;
  firstName: string;
  role: 'user' | 'admin';
  eula: { version: number; accepted: boolean };
  pendingRequests?: number;
}

export interface Eula {
  version: number;
  date: string;
  title: string;
  sections: [string, string][];
  checkbox: string;
  accepted: boolean;
}

const LOCAL: Me = { signedIn: false, username: '', firstName: '', role: 'user', eula: { version: 0, accepted: true } };
const SIGNED_OUT: Me = { ...LOCAL, eula: { version: 0, accepted: false } };

let me: Me = LOCAL;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export async function loadMe(): Promise<void> {
  if (!WEB) return;
  try {
    const res = await fetch('/api/me', { cache: 'no-store' });
    const data = res.ok ? ((await res.json()) as Partial<Me>) : null;
    me = data?.signedIn ? (data as Me) : SIGNED_OUT;
  } catch {
    me = SIGNED_OUT;
  }
  notify();
}

export function useMe(): Me {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => me,
  );
}

export async function fetchEula(): Promise<Eula> {
  const res = await fetch('/api/eula', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Couldn't load the user agreement (${res.status}).`);
  return (await res.json()) as Eula;
}

export async function acceptEula(): Promise<void> {
  const res = await fetch('/api/eula', { method: 'POST' });
  if (!res.ok) throw new Error(`Couldn't save your acceptance (${res.status}). Try again.`);
  me = { ...me, eula: { ...me.eula, accepted: true } };
  notify();
}

export async function signOut(): Promise<void> {
  await fetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
  location.replace('/');
}

/** Admin: refresh the waiting-requests count after approving or denying. */
export function setPendingRequests(n: number): void {
  me = { ...me, pendingRequests: n };
  notify();
}
