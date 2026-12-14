import { getListWorkflowsQueryKey, useListWorkflows } from '@area/shared';
import {
  Button,
  Group,
  Loader,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { FormError } from '../auth/form-error.tsx';
import { toFormProblem } from '../auth/problem.ts';
import { WorkflowCard } from './workflow-card.tsx';

// List, enable, disable and delete workflows (mock "workflows", api.md §2).
export function WorkflowsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const workflows = useListWorkflows();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: getListWorkflowsQueryKey() });
  const fail = (err: unknown) => setError(toFormProblem(err, []).root ?? null);
  const list = workflows.data?.data;
  const running = list?.filter((w) => w.enabled).length ?? 0;

  return (
    <Stack gap="lg" maw={880}>
      <Group justify="space-between" align="flex-start">
        <div>
          <Title order={1}>{t('workflows.title')}</Title>
          {list !== undefined && list.length > 0 && (
            <Text c="dimmed" mt={8}>
              {t('workflows.runningCount', { running, total: list.length })}
            </Text>
          )}
        </div>
        <Button component={Link} to="/workflows/new">
          {t('workflows.new')}
        </Button>
      </Group>
      {error !== null && (
        <FormError
          withCloseButton
          closeButtonLabel={t('workflows.dismiss')}
          onClose={() => setError(null)}
        >
          {t(error)}
        </FormError>
      )}
      {workflows.isPending ? (
        <Loader aria-label={t('workflows.title')} />
      ) : workflows.isError ? (
        <FormError>
          <Stack gap="xs" align="flex-start">
            {t('workflows.loadError')}
            <Button
              size="xs"
              variant="outline"
              onClick={() => void workflows.refetch()}
            >
              {t('workflows.retry')}
            </Button>
          </Stack>
        </FormError>
      ) : list?.length === 0 ? (
        <Text c="dimmed">{t('workflows.empty')}</Text>
      ) : (
        <SimpleGrid cols={{ base: 1, md: 2 }}>
          {list?.map((workflow) => (
            <WorkflowCard
              key={workflow.id}
              workflow={workflow}
              onSettled={refresh}
              onError={fail}
            />
          ))}
        </SimpleGrid>
      )}
    </Stack>
  );
}
