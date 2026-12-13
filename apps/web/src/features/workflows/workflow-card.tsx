import type { Language, WorkflowSummaryDtoOutput } from '@area/shared';
import { Button, Card, Group, Stack, Switch, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { FILTER_LABELS, formatDate } from './workflows.ts';

// One workflow, as in the "workflows" mock: name, on/off switch, last change; plus delete.
export function WorkflowCard({
  workflow,
  pending,
  onToggle,
  onDelete,
}: {
  workflow: WorkflowSummaryDtoOutput;
  pending: boolean;
  onToggle: (enabled: boolean) => void;
  onDelete: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { name, enabled, updatedAt } = workflow;
  return (
    <Card withBorder radius="lg" padding="lg" component="article">
      <Stack gap="md">
        <Group justify="space-between" wrap="nowrap">
          <Title order={2} size="h4" style={{ overflowWrap: 'anywhere' }}>
            {name}
          </Title>
          <Switch
            aria-label={t('workflows.toggle', { name })}
            checked={enabled}
            disabled={pending}
            onChange={(event) => onToggle(event.currentTarget.checked)}
          />
        </Group>
        <Text
          size="sm"
          fw={enabled ? 600 : undefined}
          c={enabled ? undefined : 'dimmed'}
        >
          {t(FILTER_LABELS[enabled ? 'running' : 'paused'])}
        </Text>
        <Group justify="space-between">
          <Text size="xs" c="dimmed">
            {t('workflows.updated', {
              date: formatDate(updatedAt, i18n.language as Language),
            })}
          </Text>
          <Button
            size="xs"
            variant="outline"
            loading={pending}
            onClick={onDelete}
          >
            {t('workflows.delete')}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
