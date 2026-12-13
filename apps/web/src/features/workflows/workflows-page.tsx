import {
  getListWorkflowsQueryKey,
  useDeleteWorkflow,
  useListWorkflows,
  useSetWorkflowEnabled,
  type WorkflowSummaryDtoOutput,
} from '@area/shared';
import {
  Button,
  Group,
  Loader,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormError } from '../auth/form-error.tsx';
import { toFormProblem } from '../auth/problem.ts';
import { WorkflowCard } from './workflow-card.tsx';
import {
  FILTER_LABELS,
  FILTERS,
  filterWorkflows,
  isFilter,
  runningCount,
  type Filter,
} from './workflows.ts';

// List, enable/disable and delete the user's workflows (mock "workflows", api.md §2).
export function WorkflowsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [error, setError] = useState<string | null>(null);

  const workflows = useListWorkflows();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: getListWorkflowsQueryKey() });

  const clear = () => setError(null);
  // 404: already deleted elsewhere, the refreshed list says so.
  const fail = (err: { status?: number }) => {
    if (err.status !== 404) setError(toFormProblem(err, []).root ?? null);
  };
  const setEnabled = useSetWorkflowEnabled({
    mutation: { onMutate: clear, onError: fail, onSettled: refresh },
  });
  const remove = useDeleteWorkflow({
    mutation: { onMutate: clear, onError: fail, onSettled: refresh },
  });
  // At most one request per workflow; its card shows the spinner.
  const pendingId = setEnabled.isPending
    ? setEnabled.variables.id
    : remove.isPending
      ? remove.variables.id
      : undefined;
  const confirmDelete = ({ id, name }: WorkflowSummaryDtoOutput) => {
    if (window.confirm(t('workflows.deleteConfirm', { name })))
      remove.mutate({ id });
  };

  const all = workflows.data?.data;
  const shown = all && filterWorkflows(all, query, filter);

  return (
    <Stack gap="lg">
      <div>
        <Title order={1}>{t('workflows.title')}</Title>
        {all && (
          <Text c="dimmed" mt={4}>
            {t('workflows.summary', {
              running: runningCount(all),
              total: all.length,
            })}
          </Text>
        )}
      </div>
      {error !== null && (
        <FormError
          withCloseButton
          closeButtonLabel={t('workflows.dismiss')}
          onClose={clear}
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
      ) : (
        <>
          <Group gap="md">
            <TextInput
              type="search"
              flex="1 1 260px"
              aria-label={t('workflows.search')}
              placeholder={t('workflows.search')}
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
            <SegmentedControl
              aria-label={t('workflows.filter')}
              value={filter}
              onChange={(value) => {
                if (isFilter(value)) setFilter(value);
              }}
              data={FILTERS.map((value) => ({
                value,
                label: t(FILTER_LABELS[value]),
              }))}
            />
          </Group>
          {shown?.length === 0 ? (
            <Text c="dimmed">
              {t(all?.length === 0 ? 'workflows.empty' : 'workflows.noMatch')}
            </Text>
          ) : (
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
              {shown?.map((workflow) => (
                <WorkflowCard
                  key={workflow.id}
                  workflow={workflow}
                  pending={pendingId === workflow.id}
                  onToggle={(enabled) =>
                    setEnabled.mutate({ id: workflow.id, data: { enabled } })
                  }
                  onDelete={() => confirmDelete(workflow)}
                />
              ))}
            </SimpleGrid>
          )}
        </>
      )}
    </Stack>
  );
}
