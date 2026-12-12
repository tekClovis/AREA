import { beforeEach, describe, expect, it, vi } from 'vitest';

const logout = vi.fn();
const refresh = vi.fn();
vi.mock('@area/shared', () => ({ logout, refresh }));

type Actions = typeof import('./actions.ts');
type Session = typeof import('./session.ts');

describe('auth actions', () => {
  let a: Actions;
  let s: Session;

  beforeEach(async () => {
    vi.resetModules();
    logout.mockReset();
    refresh.mockReset();
    a = await import('./actions.ts');
    s = await import('./session.ts');
  });

  it('startSession signs in with the access token', () => {
    a.startSession('t1');
    expect(s.getSession()).toEqual({ status: 'signed-in', accessToken: 't1' });
  });

  it('signOut calls /logout then clears the token', async () => {
    a.startSession('t1');
    logout.mockResolvedValue({ status: 204 });
    await a.signOut();
    expect(logout).toHaveBeenCalledTimes(1);
    expect(s.getSession()).toEqual({ status: 'signed-out', accessToken: null });
  });

  it('signOut clears the token even when the request fails', async () => {
    a.startSession('t1');
    logout.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(a.signOut()).rejects.toThrow('Failed to fetch');
    expect(s.getSession().status).toBe('signed-out');
  });

  it('refreshOnUnauthorized is true when a new token arrives', async () => {
    refresh.mockResolvedValue({ data: { accessToken: 't2' } });
    await expect(a.refreshOnUnauthorized()).resolves.toBe(true);
    expect(s.getSession().accessToken).toBe('t2');
  });

  it('refreshOnUnauthorized is false on 401 and on other failures', async () => {
    refresh.mockRejectedValueOnce(
      Object.assign(new Error('401'), { status: 401 }),
    );
    await expect(a.refreshOnUnauthorized()).resolves.toBe(false);
    refresh.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(a.refreshOnUnauthorized()).resolves.toBe(false);
    expect(s.getSession().status).toBe('signed-out');
  });
});
