import { useGetWorkflow } from '@area/shared';
import { Anchor, Grid, Loader, Stack, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { RunDetail } from './run-detail.tsx';
import { RunList } from './run-list.tsx';
import { RunsError, retryServerErrors } from './runs-error.tsx';

// A workflow's run history: the runs on one side, the selected one (`?run=`) on the other.
export function RunsPage() {
  const { t } = useTranslation();
  // The route is `/workflows/:id/runs`: the id is always there.
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const runId = params.get('run');
  // The title, and the first sign of an unknown or foreign workflow id.
  const workflow = useGetWorkflow(id, {
    query: { retry: retryServerErrors },
  });

  return (
    <Stack gap="lg" pt="xs">
      <Anchor
        component={Link}
        to="/"
        fw={600}
        c="var(--area-ink)"
        underline="always"
      >
        ‹ {t('runs.back')}
      </Anchor>
      {workflow.isError ? (
        <RunsError
          error={workflow.error}
          onRetry={() => void workflow.refetch()}
        />
      ) : workflow.data === undefined ? (
        <Loader aria-label={t('runs.title')} />
      ) : (
        <>
          <div>
            <Text c="dimmed">{t('runs.title')}</Text>
            <Title order={1}>{workflow.data.data.name}</Title>
          </div>
          <Grid gap="xl">
            <Grid.Col span={{ base: 12, md: 5 }}>
              <RunList workflowId={id} selected={runId} />
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 7 }}>
              {runId === null ? (
                <Text c="dimmed">{t('runs.select')}</Text>
              ) : (
                <RunDetail workflowId={id} runId={runId} />
              )}
            </Grid.Col>
          </Grid>
        </>
      )}
    </Stack>
  );
}
