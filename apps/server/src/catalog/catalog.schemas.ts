import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const localizedText = z.object({ en: z.string(), fr: z.string() });

const catalogNode = z.object({
  // `<provider>.<snake_name>`, the `type` a workflow node stores.
  type: z.string(),
  name: localizedText,
  description: localizedText,
  // A JSON Schema document; each field carries `label: { en, fr }`.
  params: z.record(z.string(), z.unknown()),
  // The keys `{{ <nodeId>.<key> }}` may read.
  publishes: z.array(z.string()),
});

const catalogService = z.object({
  id: z.string(),
  name: localizedText,
  actions: z.array(catalogNode),
  reactions: z.array(catalogNode),
});

// GET /about.json (docs/architecture/api.md §2, §9).
export class CatalogDto extends createZodDto(
  z.object({
    // Bumped only when older clients can no longer read this format.
    version: z.number().int(),
    services: z.array(catalogService),
  }),
) {}
