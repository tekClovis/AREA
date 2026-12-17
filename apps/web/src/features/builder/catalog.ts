// What the builder reads from the catalogue (/about.json): menu entries and step names.
// The condition is not a service, so it is never listed here.
import type { CatalogDtoOutput, Language } from '@area/shared';

export type MenuGroup = {
  service: string;
  items: { type: string; name: string }[];
};

// One group per service that has entries; `actions` feed the trigger, `reactions` the steps.
export function menuGroups(
  catalog: CatalogDtoOutput | undefined,
  lang: Language,
  kind: 'actions' | 'reactions',
): MenuGroup[] {
  return (catalog?.services ?? []).flatMap((service) => {
    const items = service[kind].map(({ type, name }) => ({
      type,
      name: name[lang],
    }));
    return items.length > 0 ? [{ service: service.name[lang], items }] : [];
  });
}

// "GitHub" + "New issue" (and the service id) for a node type, or undefined when the
// catalogue lacks it.
export function describeStep(
  catalog: CatalogDtoOutput | undefined,
  lang: Language,
  type: string,
): { serviceId: string; service: string; name: string } | undefined {
  for (const service of catalog?.services ?? []) {
    const found = [...service.actions, ...service.reactions].find(
      (n) => n.type === type,
    );
    if (found) {
      return {
        serviceId: service.id,
        service: service.name[lang],
        name: found.name[lang],
      };
    }
  }
  return undefined;
}

// The JSON Schema of a node type's params, as /about.json sends it.
export function paramsSchema(
  catalog: CatalogDtoOutput | undefined,
  type: string,
): unknown {
  return catalog?.services
    .flatMap((s) => [...s.actions, ...s.reactions])
    .find((n) => n.type === type)?.params;
}
