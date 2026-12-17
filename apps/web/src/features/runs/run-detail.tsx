import {
  useGetRun,
  type Language,
  type RunDtoOutputNodesItem,
} from '@area/shared';
import {
  Alert,
  Badge,
  Card,
  Code,
  Group,
  Loader,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { useTranslation } from 'react-i18next';
import {
  formatDateTime,
  formatDuration,
  isFinished,
  runProgress,
  statusColor,
} from './runs.ts';
import { RunsError, retryServerErrors } from './runs-error.tsx';

// Polling period while the run is queued or running.
const pollMs = 3000;

// One run: when, which version, how long, then what each step did (mock "run").
// Fetched by id, so a run older than the loaded list pages still shows.
export function RunDetail({
  workflowId,
  runId,
}: {
  workflowId: string;
  runId: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const run = useGetRun(workflowId, runId, {
    query: {
      retry: retryServerErrors,
      // A finished run will not change; a failed fetch waits for "Try again".
      refetchInterval: (q) =>
        q.state.status === 'error' ||
        (q.state.data !== undefined && isFinished(q.state.data.data.status))
          ? false
          : pollMs,
    },
  });

  if (run.isError)
    return <RunsError error={run.error} onRetry={() => void run.refetch()} />;
  if (run.data === undefined) return <Loader aria-label={t('runs.steps')} />;
  const { status, error, createdAt, startedAt, finishedAt, nodes } =
    run.data.data;
  const duration = formatDuration(startedAt, finishedAt, lang);
  const { done, total, failedStep } = runProgress(nodes);
  const facts = [
    t('runs.version', { version: run.data.data.workflowVersion }),
    duration === null ? null : t('runs.took', { duration }),
    failedStep === null
      ? t('runs.stepsDone', { done, total })
      : t('runs.failedAt', { step: failedStep }),
  ].filter((fact) => fact !== null);

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <Title order={2} size="h3">
          {t('runs.runOf', { date: formatDateTime(createdAt, lang) })}
        </Title>
        <Badge variant="light" color={statusColor[status]}>
          {t(`runs.status.${status}`)}
        </Badge>
      </Group>
      <Text c="dimmed">{facts.join(' · ')}</Text>
      {error !== null && (
        <Alert role="alert" color="red" variant="light">
          {error}
        </Alert>
      )}
      <Title order={3} size="h4">
        {t('runs.steps')}
      </Title>
      {nodes.map((node, i) => (
        <StepCard key={node.nodeId} node={node} index={i + 1} />
      ))}
    </Stack>
  );
}

function StepCard({
  node,
  index,
}: {
  node: RunDtoOutputNodesItem;
  index: number;
}) {
  const { t } = useTranslation();
  return (
    <Card withBorder radius="lg" padding="md" component="article">
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap">
          <Text fw={600}>{t('runs.step', { index, type: node.type })}</Text>
          <Badge variant="light" color={statusColor[node.status]}>
            {t(`runs.node.${node.status}`)}
          </Badge>
        </Group>
        {node.error !== null && (
          <Text size="sm" c="red">
            {node.error}
          </Text>
        )}
        {node.output !== null && (
          <>
            <Text size="sm" fw={600}>
              {t('runs.output')}
            </Text>
            <Code block>{JSON.stringify(node.output, null, 2)}</Code>
          </>
        )}
      </Stack>
    </Card>
  );
}
