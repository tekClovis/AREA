// The services page's logic: no provider is named here, cards follow what the server lists.
import type {
  CatalogDtoOutput,
  ConnectionDtoOutput,
  Language,
} from '@area/shared';

export type ServiceNode = { type: string; name: string };

export type ServiceCard = {
  provider: string;
  name: string;
  connected: boolean;
  triggers: ServiceNode[];
  reactions: ServiceNode[];
};

// One card per connection, in the server's order; the catalogue only adds names and nodes,
// so a missing or failed catalogue still leaves a usable page.
export function toServiceCards(
  connections: ConnectionDtoOutput[],
  catalog: CatalogDtoOutput | undefined,
  lang: Language,
): ServiceCard[] {
  const nodes = (list: { type: string; name: Record<Language, string> }[]) =>
    list.map(({ type, name }) => ({ type, name: name[lang] }));
  return connections.map(({ provider, connected }) => {
    const service = catalog?.services.find((s) => s.id === provider);
    return {
      provider,
      name: service?.name[lang] ?? provider,
      connected,
      triggers: nodes(service?.actions ?? []),
      reactions: nodes(service?.reactions ?? []),
    };
  });
}

// The card's badge, as in the mock: "GitHub" → "GH", else the first two letters.
export function initials(name: string): string {
  const capitals = name.replace(/[^A-Z]/g, '');
  return (capitals.length >= 2 ? capitals : name).slice(0, 2).toUpperCase();
}

// The `?error=` keys the connect callback sends back (server CallbackError, api.md §4).
const CALLBACK_ERRORS = new Set([
  'invalid-state',
  'access-denied',
  'provider-error',
]);

// An i18n key, never the raw value: the query string is attacker-controlled.
export function oauthErrorKey(value: string | null): string | null {
  if (value === null) return null;
  return `oauthErrors.${CALLBACK_ERRORS.has(value) ? value : 'provider-error'}`;
}

// The provider's authorize URL is always https; anything else is not followed.
export function isSafeRedirect(url: string): boolean {
  // canParse, not URL.parse: Safari 17 lacks the latter.
  return URL.canParse(url) && new URL(url).protocol === 'https:';
}
