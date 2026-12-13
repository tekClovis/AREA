import type { Provider } from '../provider';

// Todoist OAuth2 configuration (#48).
// `data:read_write` covers reading tasks (triggers) and creating/completing tasks (reactions).
// Todoist has no RFC 7009 revocation endpoint, so disconnecting only deletes the stored tokens.
export const todoistProvider: Provider = {
  id: 'todoist',
  connect: {
    kind: 'oauth2',
    authorizationUrl: 'https://todoist.com/oauth/authorize',
    tokenUrl: 'https://todoist.com/oauth/access_token',
    scopes: ['data:read_write'],
    clientIdEnv: 'TODOIST_CLIENT_ID',
    clientSecretEnv: 'TODOIST_CLIENT_SECRET',
  },
  nodes: [],
};
