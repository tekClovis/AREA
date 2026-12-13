import type { NodeDefinition } from '../nodes/node';

// How a service is connected; `connections/` runs every `oauth2` provider's flow
// (docs/architecture/file-architecture.md). Non-OAuth providers (Telegram, #49) use `link-code`.
export type OAuth2Connect = {
  kind: 'oauth2';
  authorizationUrl: string;
  tokenUrl: string;
  // RFC 7009 endpoint; without one, disconnecting only deletes the stored tokens.
  revocationUrl?: string;
  scopes: readonly string[];
  // Names of the env variables holding the OAuth app's credentials, e.g. GITHUB_CLIENT_ID.
  clientIdEnv: string;
  clientSecretEnv: string;
};

export type LinkCodeConnect = {
  kind: 'link-code';
};

export type ConnectMethod = OAuth2Connect | LinkCodeConnect;

export type Provider = {
  // Stored in service_connection.provider and used in URLs: lowercase, e.g. 'github'.
  id: string;
  connect: ConnectMethod;
  // Its triggers and reactions, typed `<id>.<snake_name>`.
  nodes: readonly NodeDefinition[];
};
