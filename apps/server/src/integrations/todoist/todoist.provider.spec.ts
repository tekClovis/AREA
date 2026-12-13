import { describe, expect, it } from 'vitest';
import { buildAuthorizationUrl } from '../../connections/oauth2';
import { integrations } from '../integrations';
import { todoistProvider } from './todoist.provider';

describe('todoistProvider', () => {
  it('is registered in integrations with Todoist OAuth2 config', () => {
    expect(integrations).toContain(todoistProvider);
    expect(todoistProvider.id).toBe('todoist');
    expect(todoistProvider.connect).toEqual({
      kind: 'oauth2',
      authorizationUrl: 'https://todoist.com/oauth/authorize',
      tokenUrl: 'https://todoist.com/oauth/access_token',
      scopes: ['data:read_write'],
      clientIdEnv: 'TODOIST_CLIENT_ID',
      clientSecretEnv: 'TODOIST_CLIENT_SECRET',
    });
  });

  it('builds a Todoist authorization URL with data:read_write scope', () => {
    if (todoistProvider.connect.kind !== 'oauth2') {
      throw new Error('Expected oauth2 connect');
    }
    const url = new URL(
      buildAuthorizationUrl(
        todoistProvider.connect,
        'client-123',
        'http://localhost:8081/api/connections/todoist/callback',
        'state-xyz',
        'challenge-abc',
      ),
    );
    expect(url.origin + url.pathname).toBe(
      'https://todoist.com/oauth/authorize',
    );
    expect(url.searchParams.get('client_id')).toBe('client-123');
    expect(url.searchParams.get('scope')).toBe('data:read_write');
    expect(url.searchParams.get('state')).toBe('state-xyz');
    expect(url.searchParams.get('code_challenge')).toBe('challenge-abc');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  });
});
