import {
  getListRunsQueryKey,
  listRuns,
  type Language,
  type RunPageDtoOutputItemsItem,
} from '@area/shared';
import {
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Stack,
  Text,
} from '@mantine/core';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatDateTime, statusColor } from './runs.ts';
import { RunsError, retryServerErrors } from './runs-error.tsx';

// The server's default page size; the cursor is opaque and passed back unchanged.
const limit = 20;

// The workflow's runs, newest first, one page at a time (mock "run", "Recent runs").
export function RunList({
  workflowId,
  selected,
}: {
  workflowId: string;
  selected: string | null;
}) {
  const { t } = useTranslation();
  const runs = useInfiniteQuery({
    queryKey: getListRunsQueryKey(workflowId, { limit }),
    queryFn: ({ pageParam, signal }) =>
      listRuns(workflowId, { limit, cursor: pageParam }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.data.nextCursor ?? undefined,
    retry: retryServerErrors,
  });

  if (runs.isError)
    return <RunsError error={runs.error} onRetry={() => void runs.refetch()} />;
  if (runs.data === undefined) return <Loader aria-label={t('runs.title')} />;
  const items = runs.data.pages.flatMap((page) => page.data.items);
  if (items.length === 0) return <Text c="dimmed">{t('runs.empty')}</Text>;

  return (
    <Stack gap="md" align="flex-start">
      <Stack
        component="ul"
        gap={0}
        m={0}
        p={0}
        w="100%"
        style={{ listStyle: 'none' }}
      >
        {items.map((run) => (
          <RunRow key={run.id} run={run} current={run.id === selected} />
        ))}
      </Stack>
      {runs.hasNextPage && (
        <Button
          variant="outline"
          size="sm"
          loading={runs.isFetchingNextPage}
          onClick={() => void runs.fetchNextPage()}
        >
          {t('runs.older')}
        </Button>
      )}
    </Stack>
  );
}

function RunRow({
  run,
  current,
}: {
  run: RunPageDtoOutputItemsItem;
  current: boolean;
}) {
  const { t, i18n } = useTranslation();
  return (
    <Group
      component="li"
      gap="sm"
      align="flex-start"
      wrap="nowrap"
      py="sm"
      style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}
    >
      <Badge variant="light" color={statusColor[run.status]} miw={72}>
        {t(`runs.status.${run.status}`)}
      </Badge>
      <Stack gap={2} miw={0}>
        {/* The selected run lives in the URL, so it survives a reload or a shared link. */}
        <Anchor
          component={Link}
          to={`?run=${run.id}`}
          aria-current={current ? 'page' : undefined}
          fw={current ? 700 : 500}
          c="var(--area-ink)"
        >
          {formatDateTime(run.createdAt, i18n.language as Language)}
        </Anchor>
        {run.error !== null && (
          <Text size="sm" c="dimmed" lineClamp={2}>
            {run.error}
          </Text>
        )}
      </Stack>
    </Group>
  );
}
