import { z } from 'zod';
import type { Provider } from '../integrations/provider';
import type { NodeDefinition } from '../nodes/node';
import { NodeRegistry } from '../nodes/node-registry';
import type { CatalogDto } from './catalog.schemas';

export const CATALOG_VERSION = 1;

const describeNode = (node: NodeDefinition) => ({
  type: node.type,
  name: node.name,
  description: node.description,
  // The input side: what the user fills in, so a `.default()` field is optional.
  params: z.toJSONSchema(node.params, { io: 'input' }),
  publishes: [...node.publishes],
});

// Built once at startup; the registry refuses an invalid node before anything is served.
export function buildCatalog(providers: readonly Provider[]): CatalogDto {
  new NodeRegistry(providers);
  return {
    version: CATALOG_VERSION,
    services: providers.map((provider) => ({
      id: provider.id,
      name: provider.name,
      actions: provider.nodes
        .filter((node) => node.kind === 'trigger')
        .map(describeNode),
      reactions: provider.nodes
        .filter((node) => node.kind === 'reaction')
        .map(describeNode),
    })),
  };
}
