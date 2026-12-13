import { z } from 'zod';
import type { Provider } from '../integrations/provider';
import type { NodeDefinition } from '../nodes/node';
import { NodeRegistry } from '../nodes/node-registry';
import type { CatalogDto } from './catalog.schemas';

export const CATALOG_VERSION = 1;

// The languages both clients ship.
type Language = 'en' | 'fr';

type LocalizedText = Record<Language, string>;

// One file per language in i18n/, keyed by provider id, then node name and param name:
// { "github": { "name": …, "nodes": { "new_issue": { "name", "description", "params": { "repo": … } } } } }
type ServiceMessages = {
  name?: string;
  nodes?: Record<
    string,
    { name?: string; description?: string; params?: Record<string, string> }
  >;
};
export type CatalogMessages = Record<Language, Record<string, ServiceMessages>>;

// English is required, or the server refuses to start; another language missing a text
// falls back to the English one, so a client never shows a blank.
function localize(messages: CatalogMessages, path: string[]): LocalizedText {
  const text = (language: Language): string | undefined => {
    const value = path.reduce<unknown>(
      (node, key) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[key]
          : undefined,
      messages[language],
    );
    return typeof value === 'string' && value !== '' ? value : undefined;
  };
  const en = text('en');
  if (en === undefined)
    throw new Error(`Missing translation: en:${path.join('.')}`);
  return { en, fr: text('fr') ?? en };
}

function describeNode(
  messages: CatalogMessages,
  providerId: string,
  node: NodeDefinition,
) {
  const base = [providerId, 'nodes', node.type.slice(providerId.length + 1)];
  const name = localize(messages, [...base, 'name']);
  const description = localize(messages, [...base, 'description']);
  // The input side: what the user fills in, so a `.default()` field is optional.
  const params = z.toJSONSchema(node.params, { io: 'input' });
  // Set on the field itself, so a nullable field (an `anyOf`) is labelled too.
  for (const [key, field] of Object.entries(params.properties ?? {}))
    params.properties![key] = {
      ...(field as object),
      label: localize(messages, [...base, 'params', key]),
    };
  return {
    type: node.type,
    name,
    description,
    params,
    publishes: [...node.publishes],
  };
}

// Built once at startup; an invalid node or a missing English text stops the boot.
export function buildCatalog(
  providers: readonly Provider[],
  messages: CatalogMessages,
): CatalogDto {
  new NodeRegistry(providers);
  return {
    version: CATALOG_VERSION,
    services: providers.map((provider) => {
      const describe = (node: NodeDefinition) =>
        describeNode(messages, provider.id, node);
      return {
        id: provider.id,
        name: localize(messages, [provider.id, 'name']),
        actions: provider.nodes
          .filter((node) => node.kind === 'trigger')
          .map(describe),
        reactions: provider.nodes
          .filter((node) => node.kind === 'reaction')
          .map(describe),
      };
    }),
  };
}
