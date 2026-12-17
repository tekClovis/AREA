import {
  useDeleteWorkflow,
  useSetWorkflowEnabled,
  type Language,
  type WorkflowSummaryDtoOutput,
} from '@area/shared';
import { Button, Card, Group, Stack, Switch, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatDate } from './workflows.ts';

// One workflow, as in the "workflows" mock: name, on/off switch, then delete.
// Each card owns its requests, so several can run at once.
export function WorkflowCard({
  workflow,
  onSettled,
  onError,
}: {
  workflow: WorkflowSummaryDtoOutput;
  // Refreshes the list once a request ends, whatever its result.
  onSettled: () => Promise<unknown>;
  onError: (err: unknown) => void;
}) {
  const { t, i18n } = useTranslation();
  const { id, name, enabled, updatedAt } = workflow;
  // 404: deleted elsewhere, the refreshed list says so.
  const handlers = {
    onError: (err: { status?: number }) => {
      if (err.status !== 404) onError(err);
    },
    onSettled,
  };
  const toggle = useSetWorkflowEnabled({ mutation: handlers });
  const remove = useDeleteWorkflow({ mutation: handlers });
  const busy = toggle.isPending || remove.isPending;
  // Shows the requested state while the request runs.
  const shownEnabled = toggle.isPending
    ? toggle.variables.data.enabled
    : enabled;
  const confirmDelete = () => {
    if (window.confirm(t('workflows.deleteConfirm', { name })))
      remove.mutate({ id });
  };

  return (
    <Card withBorder radius="lg" padding="lg" component="article">
      <Stack gap="md">
        <Group justify="space-between" wrap="nowrap">
          <Title order={2} size="h4">
            {name}
          </Title>
          <Switch
            size="md"
            color="dark"
            checked={shownEnabled}
            disabled={busy}
            aria-label={t('workflows.running', { name })}
            onChange={(e) =>
              toggle.mutate({ id, data: { enabled: e.currentTarget.checked } })
            }
          />
        </Group>
        <Group justify="space-between">
          <Text size="sm" c="dimmed">
            {t(shownEnabled ? 'workflows.on' : 'workflows.paused')} ·{' '}
            {t('workflows.updated', {
              date: formatDate(updatedAt, i18n.language as Language),
            })}
          </Text>
          <Group gap="xs">
            <Button
              size="sm"
              variant="outline"
              component={Link}
              to={`/workflows/${id}/runs`}
            >
              {t('runs.open')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              component={Link}
              to={`/workflows/${id}`}
            >
              {t('workflows.edit')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={remove.isPending}
              disabled={toggle.isPending}
              onClick={confirmDelete}
            >
              {t('workflows.delete')}
            </Button>
          </Group>
        </Group>
      </Stack>
    </Card>
  );
}
