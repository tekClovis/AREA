import {
  getListWorkflowsQueryKey,
  tokens,
  useListWorkflows,
} from '@area/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/button.tsx';
import { SegmentedControl } from '../../components/segmented-control.tsx';
import { usePalette } from '../../components/use-palette.ts';
import { FormError } from '../auth/form-error.tsx';
import { LogoutButton } from '../auth/logout-button.tsx';
import { toFormProblem } from '../auth/problem.ts';
import { WorkflowCard } from './workflow-card.tsx';
import { filterWorkflows, type Filter } from './workflows.ts';

// List, enable and disable workflows (mobile mock "workflows", api.md §2). No building:
// that is the web app's job.
export function WorkflowsScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');
  const [error, setError] = useState<string | null>(null);
  // Own flag: isRefetching is also true after a switch, which must not spin the list.
  const [refreshing, setRefreshing] = useState(false);
  const workflows = useListWorkflows();
  const list = workflows.data?.data;
  const running = list?.filter((w) => w.enabled).length ?? 0;
  const shown = filterWorkflows(list ?? [], filter);
  const muted = { color: palette.muted, fontSize: tokens.font.size.body };

  function refresh() {
    return queryClient.invalidateQueries({
      queryKey: getListWorkflowsQueryKey(),
    });
  }

  function fail(err: unknown) {
    setError(toFormProblem(err, []).root ?? null);
  }

  function retry() {
    void workflows.refetch();
  }

  // No focus refetch on React Native: pulling down is how a change made on the web shows up.
  function pullToRefresh() {
    setRefreshing(true);
    void workflows.refetch().finally(() => setRefreshing(false));
  }

  function dismiss() {
    setError(null);
  }

  let body: ReactNode;
  if (workflows.isPending) {
    body = (
      <ActivityIndicator
        accessibilityLabel={t('workflows.title')}
        color={palette.ink}
      />
    );
  } else if (workflows.isError) {
    body = (
      <>
        <FormError>{t('workflows.loadError')}</FormError>
        <Button variant="soft" label={t('workflows.retry')} onPress={retry} />
      </>
    );
  } else if (list?.length === 0) {
    body = <Text style={muted}>{t('workflows.empty')}</Text>;
  } else if (shown.length === 0) {
    body = <Text style={muted}>{t('workflows.noMatch')}</Text>;
  } else {
    body = shown.map((workflow) => (
      <WorkflowCard
        key={workflow.id}
        workflow={workflow}
        onSettled={refresh}
        onError={fail}
        disabled={refreshing}
      />
    ));
  }

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.screen, { backgroundColor: palette.canvas }]}
    >
      <ScrollView
        testID="workflows-list"
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={pullToRefresh}
            tintColor={palette.ink}
            colors={[palette.ink]}
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.titles}>
            <Text style={[styles.title, { color: palette.ink }]}>
              {t('workflows.title')}
            </Text>
            {list !== undefined && list.length > 0 && (
              <Text style={muted}>
                {t('workflows.runningCount', { running, total: list.length })}
              </Text>
            )}
          </View>
          <Link
            href="/settings"
            style={[
              styles.settings,
              { backgroundColor: palette.surface, color: palette.ink },
            ]}
          >
            {t('home.settings')}
          </Link>
        </View>
        <SegmentedControl
          label={t('workflows.filter')}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('workflows.all') },
            { value: 'running', label: t('workflows.on') },
            { value: 'paused', label: t('workflows.paused') },
          ]}
        />
        {error !== null && (
          <>
            <FormError>{t(error)}</FormError>
            <Button
              variant="soft"
              label={t('workflows.dismiss')}
              onPress={dismiss}
            />
          </>
        )}
        {body}
        <Text style={[styles.note, { color: palette.muted }]}>
          {t('workflows.builtOnWeb')}
        </Text>
        <LogoutButton />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 24, gap: 12 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 16,
    paddingBottom: 4,
  },
  titles: { flexShrink: 1, gap: 4 },
  title: {
    fontSize: tokens.font.size.title,
    fontWeight: String(tokens.font.weight.semibold) as '600',
    letterSpacing: -1.2,
  },
  settings: {
    borderRadius: tokens.radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 12,
    overflow: 'hidden',
    fontSize: tokens.font.size.label,
    fontWeight: String(tokens.font.weight.semibold) as '600',
  },
  note: {
    textAlign: 'center',
    fontSize: tokens.font.size.label,
    marginTop: 8,
  },
});
