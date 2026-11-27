// The signed-in account on the website: who it is, whether they've accepted the
// user agreement, and (for the admin) how many account requests are waiting.
// The Mac app has no accounts; there everything here reports full access.
import { useSyncExternalStore } from 'react';
import { WEB } from './web';

export interface Me {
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

const LOCAL: Me = { username: '', firstName: '', role: 'user', eula: { version: 0, accepted: true } };

let me: Me = LOCAL;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export async function loadMe(): Promise<void> {
  if (!WEB) return;
  const res = await fetch('/api/me', { cache: 'no-store' });
  if (res.status === 401 || res.status === 403) {
    location.replace('/login');
    return new Promise(() => undefined);
  }
  if (!res.ok) throw new Error(`Couldn't load your account (${res.status}).`);
  me = (await res.json()) as Me;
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
  location.replace('/login');
}

/** Admin: refresh the waiting-requests count after approving or denying. */
export function setPendingRequests(n: number): void {
  me = { ...me, pendingRequests: n };
  notify();
}
