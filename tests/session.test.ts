import { beforeEach, describe, expect, it, vi } from 'vitest';
import { session } from '@/lib/session';
import type { SessionUser } from '@/types';

const user: SessionUser = { id: 3, name: 'Priya Nair', email: 'p@x', role: { id: 5, name: 'Operation Manager' }, permissions: ['spaces.view'], avatar: 'PN' };

describe('session', () => {
  beforeEach(() => session.clear());

  it('starts signed out, remembers a token + user, and forgets both on clear', () => {
    expect(session.isSignedIn).toBe(false);
    expect(session.user).toBeNull();
    session.set('t1', user);
    expect(session.isSignedIn).toBe(true);
    expect(session.token).toBe('t1');
    expect(session.user?.name).toBe('Priya Nair');
    session.clear();
    expect(session.isSignedIn).toBe(false);
    expect(session.token).toBeNull();
  });

  it('returns the SAME user object while nothing changed (useSyncExternalStore needs a stable snapshot)', () => {
    session.set('t1', user);
    const a = session.user;
    const b = session.user;
    expect(a).toBe(b);
    session.updateUser({ ...user, name: 'Priya N.' });
    expect(session.user).not.toBe(a);
    expect(session.user?.name).toBe('Priya N.');
  });

  it('notifies subscribers on set, updateUser and clear, and stops after unsubscribe', () => {
    const listener = vi.fn();
    const stop = session.subscribe(listener);
    session.set('t1', user);
    session.updateUser(user);
    session.clear();
    expect(listener).toHaveBeenCalledTimes(3);
    stop();
    session.set('t2', user);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('a corrupt stored user reads as null rather than throwing', () => {
    localStorage.setItem('sniff-admin-user', '{not json');
    localStorage.setItem('sniff-admin-token', 't');
    expect(session.isSignedIn).toBe(true);
    expect(session.user).toBeNull();
  });
});
