import type { CatalogDtoOutput, Language } from '@area/shared';
import {
  Box,
  Button,
  Group,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useRef, type Dispatch, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { describeStep, menuGroups, paramsSchema } from './catalog.ts';
import {
  removeNode,
  setCondition,
  setParam,
  setTarget,
  setTriggerType,
} from './edit.ts';
import { outputs, type DefNode, type Handle } from './graph.ts';
import { problemText } from './problem-text.ts';
import { problemsOf, type Problem } from './problems.ts';
import { SchemaField, type TextTarget } from './schema-fields.tsx';
import { fieldsOf } from './schema-form.ts';
import { insertAt, insertKey, targetOptions, valueGroups } from './scope.ts';

const END = '__end';
const OPERATORS = ['equals', 'contains', 'includes'] as const;

// The selected step's settings, as in the mock's side panel. Also the keyboard path
// (ADR 0006): every canvas gesture has a field or a button here.
export function SettingsPanel({
  nodes,
  selected,
  catalog,
  setNodes,
  onRemoved,
  problems,
}: {
  nodes: DefNode[];
  selected: string | null;
  catalog: CatalogDtoOutput | undefined;
  setNodes: Dispatch<SetStateAction<DefNode[]>>;
  onRemoved: () => void;
  // Every save problem; the panel shows this step's under their fields (#73).
  problems: Problem[];
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  // The text field the value picker writes into, and the param it holds.
  const target = useRef<{ id: string; key: string; el: TextTarget } | null>(
    null,
  );
  const index = nodes.findIndex((n) => n.id === selected);
  const node = nodes[index];

  if (!node)
    return (
      <Text c="dimmed" size="sm">
        {t('builder.selectStep')}
      </Text>
    );

  const titleOf = (n: DefNode) => {
    if (n.kind === 'condition') return t('builder.condition');
    if (n.type === '') return t('builder.chooseTrigger');
    const found = describeStep(catalog, lang, n.type);
    return found ? `${found.service}: ${found.name}` : n.type;
  };
  const stepName = (id: string) => {
    const i = nodes.findIndex((n) => n.id === id);
    const n = nodes[i];
    return n ? t('builder.stepName', { number: i + 1, title: titleOf(n) }) : id;
  };
  const remember = (key: string) => (el: TextTarget) => {
    target.current = { id: node.id, key, el };
  };

  const fields =
    node.kind === 'condition'
      ? []
      : fieldsOf(paramsSchema(catalog, node.type), lang);
  const textOf = (key: string): string => {
    const v = node.params[key as keyof typeof node.params];
    return typeof v === 'string' ? v : '';
  };
  const write = (key: string, value: string) =>
    setNodes((prev) =>
      node.kind === 'condition'
        ? setCondition(prev, node.id, { [key]: value })
        : setParam(prev, node.id, key, value),
    );
  // Inserts `{{ id.key }}` at the caret of the last focused field of this step, else
  // at the end of its first text field.
  const textKeys =
    node.kind === 'condition'
      ? ['value', 'operand']
      : fields
          .filter((f) => f.kind === 'text' || f.kind === 'longText')
          .map((f) => f.key);
  const insert = (token: string) => {
    const key = insertKey(target.current, node.id, textKeys);
    if (key === undefined) return;
    // The remembered input, only if it is this field and still on the page.
    const el =
      target.current?.key === key &&
      target.current.id === node.id &&
      target.current.el.isConnected
        ? target.current.el
        : null;
    const next = insertAt(textOf(key), el?.selectionStart ?? undefined, token);
    write(key, next.text);
    if (el)
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(next.caret, next.caret);
      });
  };

  // The first problem's message per field, and the step-level ones.
  const mine = problemsOf(problems, node.id);
  const say = (p: Problem) =>
    problemText(
      p,
      nodes,
      catalog,
      lang,
      (k, o) => (o ? t(k, o) : t(k)),
      (k) => i18n.exists(k),
    ).message;
  const paramError = (key: string) => {
    const p = mine.find((x) => x.where.kind === 'param' && x.where.key === key);
    return p && say(p);
  };
  const outputError = (handle: Handle) => {
    const p = mine.find(
      (x) => x.where.kind === 'output' && x.where.handle === handle,
    );
    return p && say(p);
  };
  const stepErrors = mine.filter((p) => p.where.kind === 'step').map(say);
  const groups = valueGroups(nodes, node.id, catalog, lang);
  const kind = t(`builder.${node.kind}`);

  return (
    <Stack gap="md">
      <div>
        <Text size="sm" c="dimmed">
          {t('builder.stepLabel', { number: index + 1, kind })}
        </Text>
        <Title order={2} size="h3">
          {titleOf(node)}
        </Title>
      </div>

      {stepErrors.length > 0 && (
        <Text size="sm" fw={600} role="alert">
          {stepErrors.join(' ')}
        </Text>
      )}

      {node.kind === 'trigger' && (
        <Select
          label={t('builder.event')}
          placeholder={t('builder.chooseTrigger')}
          data={menuGroups(catalog, lang, 'actions').map((g) => ({
            group: g.service,
            items: g.items.map((i) => ({ value: i.type, label: i.name })),
          }))}
          value={node.type || null}
          onChange={(type) => {
            if (type) setNodes((prev) => setTriggerType(prev, type));
          }}
        />
      )}

      {node.kind === 'condition' ? (
        <>
          <TextInput
            label={t('builder.conditionValue')}
            required
            error={paramError('value')}
            value={node.params.value}
            onFocus={(e) => remember('value')(e.currentTarget)}
            onChange={(e) => write('value', e.currentTarget.value)}
          />
          <Select
            label={t('builder.operator')}
            error={paramError('operator')}
            data={OPERATORS.map((o) => ({
              value: o,
              label: t(`builder.operators.${o}`),
            }))}
            value={node.params.operator}
            allowDeselect={false}
            onChange={(o) => {
              const op = OPERATORS.find((x) => x === o);
              if (op)
                setNodes((prev) =>
                  setCondition(prev, node.id, { operator: op }),
                );
            }}
          />
          <TextInput
            label={t('builder.operand')}
            error={paramError('operand')}
            value={node.params.operand}
            onFocus={(e) => remember('operand')(e.currentTarget)}
            onChange={(e) => write('operand', e.currentTarget.value)}
          />
        </>
      ) : (
        fields.map((field) => (
          <SchemaField
            key={`${node.id}:${field.key}`}
            field={field}
            value={node.params[field.key]}
            onFocusText={remember(field.key)}
            error={paramError(field.key)}
            onChange={(value) =>
              setNodes((prev) => setParam(prev, node.id, field.key, value))
            }
          />
        ))
      )}

      {outputs(node).map(([handle, current]: [Handle, string | null]) => (
        <Select
          key={handle}
          label={t(`builder.${handle}`)}
          error={outputError(handle)}
          data={[
            { value: END, label: t('builder.end') },
            ...targetOptions(nodes, node.id, handle).map((id) => ({
              value: id,
              label: stepName(id),
            })),
          ]}
          value={
            current !== null && nodes.some((n) => n.id === current)
              ? current
              : END
          }
          allowDeselect={false}
          onChange={(to) =>
            setNodes((prev) =>
              setTarget(prev, node.id, handle, !to || to === END ? null : to),
            )
          }
        />
      ))}

      {groups.length > 0 && (
        <Box>
          <Title order={3} size="h5">
            {t('builder.values')}
          </Title>
          <Text size="sm" c="dimmed" mb="xs">
            {t('builder.valuesHint')}
          </Text>
          <Stack gap="xs">
            {groups.map((g) => (
              <div key={g.id}>
                <Text size="sm" fw={600} mb={4}>
                  {t('builder.stepName', { number: g.number, title: g.title })}
                </Text>
                <Group gap={6}>
                  {g.keys.map((key) => (
                    <Button
                      key={key}
                      size="xs"
                      variant="outline"
                      aria-label={t('builder.insertValue', {
                        value: key,
                        step: g.number,
                      })}
                      onClick={() => insert(`{{ ${g.id}.${key} }}`)}
                    >
                      {key}
                    </Button>
                  ))}
                </Group>
              </div>
            ))}
          </Stack>
        </Box>
      )}

      {node.id !== 'trigger' && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setNodes((prev) => removeNode(prev, node.id));
            onRemoved();
          }}
        >
          {t('builder.deleteStep')}
        </Button>
      )}
    </Stack>
  );
}
