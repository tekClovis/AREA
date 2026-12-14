import { z } from 'zod';
import type { Provider } from '../integrations/provider';
import type { NodeDefinition } from './node';

// The `<snake_name>` after `<provider>.` (docs/architecture/file-architecture.md).
const NODE_NAME = /^[a-z][a-z0-9_]*$/;

// Node types are not a database CHECK: this registry validates them (database.md §2).
export class NodeRegistry {
  private readonly byType = new Map<string, NodeDefinition>();
  private readonly providerByType = new Map<string, string>();

  constructor(providers: readonly Provider[]) {
    for (const provider of providers) {
      for (const node of provider.nodes) {
        // The prefix names the connection the engine hands the node.
        const prefix = `${provider.id}.`;
        if (
          !node.type.startsWith(prefix) ||
          !NODE_NAME.test(node.type.slice(prefix.length))
        )
          throw new Error(`Invalid node type for ${provider.id}: ${node.type}`);
        if (this.byType.has(node.type))
          throw new Error(`Duplicate node type: ${node.type}`);
        // Throws on a `.transform()`, which the JSON Schema export would lose (ADR 0006).
        z.toJSONSchema(node.params);
        this.byType.set(node.type, node);
        this.providerByType.set(node.type, provider.id);
      }
    }
  }

  // undefined for an unknown type; the caller reports it.
  get(type: string): NodeDefinition | undefined {
    return this.byType.get(type);
  }

  // The provider whose connection the node needs; undefined for an unknown type.
  providerOf(type: string): string | undefined {
    return this.providerByType.get(type);
  }
}
