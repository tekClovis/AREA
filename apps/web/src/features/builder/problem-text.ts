// A save problem in words: where it is ("Step 3, GitHub: Comment — Issue number") and
// what is wrong, from the code's i18n message or, for a code we do not know, the detail.
import type { CatalogDtoOutput, Language } from '@area/shared';
import { describeStep, paramsSchema } from './catalog.ts';
import type { DefNode } from './graph.ts';
import type { Problem } from './problems.ts';
import { fieldsOf } from './schema-form.ts';

type T = (key: string, options?: Record<string, unknown>) => string;

const CONDITION_LABELS: Record<string, string> = {
  value: 'builder.conditionValue',
  operator: 'builder.operator',
  operand: 'builder.operand',
};

export function problemText(
  { where, code, detail }: Problem,
  nodes: DefNode[],
  catalog: CatalogDtoOutput | undefined,
  lang: Language,
  t: T,
  exists: (key: string) => boolean,
): { where: string; message: string; step?: string } {
  const key = `builder.problems.${code}`;
  const message = exists(key)
    ? t(key)
    : t('builder.problems.other', { detail });
  if (where.kind === 'name') return { where: t('builder.name'), message };
  if (where.kind === 'workflow')
    return { where: t('builder.workflowLevel'), message };

  const index = nodes.findIndex((n) => n.id === where.id);
  const node = nodes[index];
  // Deleted since the save: nothing to point at.
  if (!node) return { where: t('builder.workflowLevel'), message };
  const found = node?.type ? describeStep(catalog, lang, node.type) : undefined;
  const title =
    node?.kind === 'condition'
      ? t('builder.condition')
      : node?.type === ''
        ? t('builder.chooseTrigger')
        : found
          ? `${found.service}: ${found.name}`
          : (node?.type ?? where.id);
  const step = t('builder.stepName', { number: index + 1, title });

  let field: string | undefined;
  if (where.kind === 'output') field = t(`builder.${where.handle}`);
  if (where.kind === 'param') {
    const condition =
      node?.kind === 'condition' ? CONDITION_LABELS[where.key] : undefined;
    field = condition
      ? t(condition)
      : (fieldsOf(paramsSchema(catalog, node?.type ?? ''), lang).find(
          (f) => f.key === where.key,
        )?.label ?? where.key);
  }
  return {
    where: field === undefined ? step : `${step} — ${field}`,
    message,
    step: where.id,
  };
}
