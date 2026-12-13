import { z } from 'zod';
import type { Provider } from '../integrations/provider';
import type { NodeDefinition } from './node';

// The `<snake_name>` after `<provider>.` (docs/architecture/file-architecture.md).
const NODE_NAME = /^[a-z][a-z0-9_]*$/;

// Clients draw a field from its label: both languages, neither empty.
function isLocalized(text: unknown): boolean {
  const { en, fr } = (text ?? {}) as { en?: unknown; fr?: unknown };
  return (
    typeof en === 'string' && en !== '' && typeof fr === 'string' && fr !== ''
  );
}

// Node types are not a database CHECK: this registry validates them (database.md §2).
export class NodeRegistry {
  private readonly byType = new Map<string, NodeDefinition>();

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
        // The output side throws on a `.transform()`, which ADR 0006 rules out.
        z.toJSONSchema(node.params);
        // Labels are read where the catalogue reads them: the input side.
        const schema = z.toJSONSchema(node.params, { io: 'input' });
        for (const [key, field] of Object.entries(schema.properties ?? {})) {
          if (!isLocalized((field as { label?: unknown }).label))
            throw new Error(`Missing en/fr label: ${node.type}.${key}`);
        }
        this.byType.set(node.type, node);
      }
    }
  }

  // undefined for an unknown type; the caller reports it.
  get(type: string): NodeDefinition | undefined {
    return this.byType.get(type);
  }
}
