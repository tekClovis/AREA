import type { ConfigService } from '@nestjs/config';
import type { Provider } from '../integrations/provider';
import type { ClientCredentials } from './oauth2';

// Read from the env names the provider declares; the message names the variable, never its value.
// `config` is untyped: provider credentials live under names the providers choose.
export function providerCredentials(
  config: ConfigService,
  provider: Provider,
): ClientCredentials {
  const { clientIdEnv, clientSecretEnv } = provider.connect;
  const clientId = config.get<string>(clientIdEnv);
  const clientSecret = config.get<string>(clientSecretEnv);
  if (!clientId || !clientSecret) {
    throw new Error(
      `${clientIdEnv} and ${clientSecretEnv} must be set to connect ${provider.id}`,
    );
  }
  return { clientId, clientSecret };
}
