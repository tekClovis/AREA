import {
  Box,
  Card,
  Group,
  Menu,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { serviceIcon } from '@area/shared';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../components/icon.tsx';
import { initials } from '../services/services.ts';
import type { MenuGroup } from './catalog.ts';
import type { NewStep } from './edit.ts';
import type { DefNode, Handle as Output } from './graph.ts';

export type StepData = {
  node: DefNode;
  // 1-based, as in the mock's "1. Trigger".
  number: number;
  // "GitHub: new issue"; undefined for an untyped trigger or the condition.
  title: string | undefined;
  service: string | undefined;
  // Catalogue id ("github"), for the service's logo.
  serviceId: string | undefined;
  // Offered by an untyped trigger.
  triggerGroups: MenuGroup[];
  // Save problems on this step (#73), shown as the mock's "1 problem" badge.
  problems: number;
  onChooseTrigger: (type: string) => void;
};
export type StepNodeType = Node<StepData, 'step'>;

export type AddData = {
  groups: MenuGroup[];
  canAddCondition: boolean;
  onAdd: (step: NewStep) => void;
};
export type AddNodeType = Node<AddData, 'add'>;

// Width shared with the layout's column (graph.ts COLUMN keeps 40 px between cards).
export const STEP_WIDTH = 260;

const handleStyle = {
  background: 'var(--area-ink)',
  width: 10,
  height: 10,
};

function Badge({
  node,
  service,
  serviceId,
}: {
  node: DefNode;
  service?: string;
  serviceId?: string;
}) {
  if (node.kind === 'condition') {
    return (
      <Box
        aria-hidden
        w={26}
        h={26}
        mx={7}
        style={{
          border: '2px solid var(--area-ink)',
          borderRadius: 4,
          rotate: '45deg',
        }}
      />
    );
  }
  const filled = node.kind === 'trigger';
  const icon = serviceId === undefined ? undefined : serviceIcon(serviceId);
  return (
    <Box
      aria-hidden
      w={40}
      h={40}
      fz={13}
      fw={600}
      display="flex"
      style={{
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: '50%',
        border: '2px solid var(--area-ink)',
        background: filled ? 'var(--area-ink)' : undefined,
        color: filled ? 'var(--area-canvas)' : undefined,
      }}
    >
      {icon ? <Icon icon={icon} height={20} /> : service && initials(service)}
    </Box>
  );
}

function GroupItems({
  groups,
  onPick,
}: {
  groups: MenuGroup[];
  onPick: (type: string) => void;
}) {
  return groups.map(({ service, items }) => (
    <Box key={service}>
      <Menu.Label>{service}</Menu.Label>
      {items.map(({ type, name }) => (
        <Menu.Item key={type} onClick={() => onPick(type)}>
          {name}
        </Menu.Item>
      ))}
    </Box>
  ));
}

// One step of the workflow, as in the "builder" mock: badge, number and kind, name.
export function StepNode({ data, selected }: NodeProps<StepNodeType>) {
  const { t } = useTranslation();
  const { node, number, title, service, serviceId } = data;
  const kind = t(`builder.${node.kind}`);
  const outputs: Output[] =
    node.kind === 'condition' ? ['then', 'else'] : ['next'];
  return (
    <Card
      withBorder
      radius="lg"
      padding="sm"
      w={STEP_WIDTH}
      style={{
        borderColor: 'var(--area-ink)',
        borderWidth: selected || data.problems > 0 ? 3 : 1,
        background: 'var(--area-canvas)',
        overflow: 'visible',
      }}
    >
      {data.problems > 0 && (
        <Box
          pos="absolute"
          top={-11}
          right={12}
          px={8}
          fz="xs"
          fw={600}
          bg="var(--area-ink)"
          c="var(--area-canvas)"
          style={{ borderRadius: 999 }}
        >
          {t('builder.problemCount', { count: data.problems })}
        </Box>
      )}
      {node.kind !== 'trigger' && (
        <Handle type="target" position={Position.Top} style={handleStyle} />
      )}
      <Group gap="sm" wrap="nowrap">
        <Badge node={node} service={service} serviceId={serviceId} />
        <Stack gap={0} miw={0}>
          <Text size="xs" c="dimmed">
            {t('builder.stepLabel', { number, kind })}
          </Text>
          {node.kind === 'condition' ? (
            <>
              <Text fw={600}>{t('builder.condition')}</Text>
              <Text size="sm" c="dimmed">
                {t('builder.conditionHint')}
              </Text>
            </>
          ) : title !== undefined ? (
            <Text fw={600} lineClamp={2}>
              {title}
            </Text>
          ) : (
            <Menu position="bottom-start" withinPortal>
              <Menu.Target>
                <UnstyledButton className="nodrag" fw={600} td="underline">
                  {t('builder.chooseTrigger')}
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown mah={320} style={{ overflowY: 'auto' }}>
                <GroupItems
                  groups={data.triggerGroups}
                  onPick={data.onChooseTrigger}
                />
              </Menu.Dropdown>
            </Menu>
          )}
        </Stack>
      </Group>
      {outputs.map((id, i) => (
        <Handle
          key={id}
          id={id}
          type="source"
          position={Position.Bottom}
          aria-label={t(`builder.${id}`)}
          style={{
            ...handleStyle,
            left: outputs.length === 1 ? '50%' : `${25 + i * 50}%`,
          }}
        />
      ))}
    </Card>
  );
}

// The dashed "+ Add a step" box under a free output.
export function AddNode({ data }: NodeProps<AddNodeType>) {
  const { t } = useTranslation();
  return (
    <>
      <Handle
        type="target"
        position={Position.Top}
        isConnectable={false}
        style={{ ...handleStyle, visibility: 'hidden' }}
      />
      <Menu position="bottom" withinPortal>
        <Menu.Target>
          <UnstyledButton
            className="nodrag"
            w={STEP_WIDTH}
            py="md"
            ta="center"
            fw={600}
            style={{
              // React Flow turns pointer events off on this node: it is neither
              // selectable nor draggable. The button takes them back.
              pointerEvents: 'auto',
              border: '1.5px dashed var(--area-ink)',
              borderRadius: 'var(--mantine-radius-lg)',
              background: 'var(--area-canvas)',
            }}
          >
            {t('builder.addStep')}
          </UnstyledButton>
        </Menu.Target>
        <Menu.Dropdown mah={320} style={{ overflowY: 'auto' }}>
          {data.canAddCondition && (
            <Menu.Item onClick={() => data.onAdd({ kind: 'condition' })}>
              {t('builder.condition')}
            </Menu.Item>
          )}
          <GroupItems
            groups={data.groups}
            onPick={(type) => data.onAdd({ kind: 'reaction', type })}
          />
        </Menu.Dropdown>
      </Menu>
    </>
  );
}
