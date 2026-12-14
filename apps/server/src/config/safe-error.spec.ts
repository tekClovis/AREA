import { DrizzleQueryError } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { safeError } from './safe-error';

describe('safeError', () => {
  it('keeps only the code and constraint of a wrapped Postgres error', () => {
    const pg = Object.assign(new Error('duplicate key value'), {
      code: '23505',
      constraint: 'users_email_key',
      detail: 'Key (lower(email))=(leak@example.org) already exists.',
    });
    const err = new DrizzleQueryError(
      'insert into users (email, password_hash) values ($1, $2)',
      ['leak@example.org', '$argon2id$v=19$leak'],
      pg,
    );

    const safe = safeError(err);

    expect(safe).toEqual({
      name: 'DrizzleQueryError',
      code: '23505',
      constraint: 'users_email_key',
    });
    expect(JSON.stringify(safe)).not.toMatch(/leak|argon2/);
  });

  it('keeps only the codes of an SMTP error', () => {
    const err = Object.assign(new Error('Recipient rejected'), {
      code: 'EENVELOPE',
      responseCode: 550,
      rejected: ['leak@example.org'],
      response: '550 leak@example.org unknown',
      command: 'RCPT TO',
    });

    expect(safeError(err)).toEqual({
      name: 'Error',
      code: 'EENVELOPE',
      responseCode: 550,
    });
  });

  it('survives non-errors and cause cycles', () => {
    expect(safeError('leak')).toEqual({ name: 'string' });
    expect(safeError(null)).toEqual({ name: 'object' });
    const loop: { cause?: unknown } = {};
    loop.cause = loop;
    expect(safeError(loop)).toEqual({ name: 'Object' });
  });

  it('ignores fields of the wrong type', () => {
    const err = Object.assign(new Error('x'), {
      code: 42,
      constraint: 1,
      responseCode: '550',
    });
    expect(safeError(err)).toEqual({ name: 'Error' });
  });

  it('names a null-prototype object and keeps its code', () => {
    const bare = Object.assign(Object.create(null), { code: 'X1' });
    expect(safeError(bare)).toEqual({ name: 'Object', code: 'X1' });
  });

  it('prefers the error name set on the instance', () => {
    const err = Object.assign(new Error('x'), { name: 'ConnectionError' });
    expect(safeError(err).name).toBe('ConnectionError');
  });
});
