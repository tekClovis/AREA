import { describe, expect, it } from 'vitest';
import { confirmedFromState, emailFromState } from './route-state.ts';

describe('route state', () => {
  it('reads the email', () => {
    expect(emailFromState({ email: 'jo@example.com' })).toBe('jo@example.com');
  });

  it.each([null, undefined, {}, { email: '' }, { email: 3 }, 'jo@example.com'])(
    'has no email in %j',
    (state) => {
      expect(emailFromState(state)).toBeNull();
    },
  );

  it('reads the confirmed flag', () => {
    expect(confirmedFromState({ confirmed: true })).toBe(true);
    for (const state of [
      null,
      undefined,
      {},
      { confirmed: 'yes' },
      { confirmed: false },
    ]) {
      expect(confirmedFromState(state)).toBe(false);
    }
  });
});
