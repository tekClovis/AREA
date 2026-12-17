import {
  getListRunsQueryKey,
  listRuns,
  tokens,
  type Language,
  type RunPageDtoOutputItemsItem,
} from '@area/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button } from '../../components/button.tsx';
import { usePalette } from '../../components/use-palette.ts';
import { RunStatus } from './run-status.tsx';
import { RunsError } from './runs-error.tsx';
import { formatDateTime, retryServerErrors } from './runs.ts';

// The server's default page size; the cursor is opaque and passed back unchanged.
const limit = 20;

// A workflow's runs, newest first, one page at a time (mobile mock "workflow", "Recent
// runs"). No steps section: summaries carry no nodes, and steps are edited on the web.
export function RunsScreen({ workflowId }: { workflowId: string }) {
  const { t } = useTranslation();
  const palette = usePalette();
  // Own flag: isRefetching is also true while an older page loads.
  const [refreshing, setRefreshing] = useState(false);
  const runs = useInfiniteQuery({
    queryKey: getListRunsQueryKey(workflowId, { limit }),
    queryFn: ({ pageParam, signal }) =>
      listRuns(workflowId, { limit, cursor: pageParam }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.data.nextCursor ?? undefined,
    retry: retryServerErrors,
  });
  const muted = { color: palette.muted, fontSize: tokens.font.size.body };

  function retry() {
    void runs.refetch();
  }

  function loadOlder() {
    void runs.fetchNextPage();
  }

  // No focus refetch on React Native: pulling down is how a new run shows up.
  function pullToRefresh() {
    setRefreshing(true);
    void runs.refetch().finally(() => setRefreshing(false));
  }

  const screen = [styles.screen, { backgroundColor: palette.canvas }];
  if (runs.isError || runs.data === undefined) {
    return (
      <View style={[screen, styles.content]}>
        {runs.isError ? (
          <RunsError error={runs.error} onRetry={retry} />
        ) : (
          <ActivityIndicator
            accessibilityLabel={t('runs.title')}
            color={palette.ink}
          />
        )}
      </View>
    );
  }
  const items = runs.data.pages.flatMap((page) => page.data.items);

  return (
    <FlatList
      testID="runs-list"
      style={screen}
      contentContainerStyle={styles.content}
      data={items}
      keyExtractor={(run) => run.id}
      renderItem={({ item }) => <RunRow workflowId={workflowId} run={item} />}
      ListEmptyComponent={<Text style={muted}>{t('runs.empty')}</Text>}
      ListFooterComponent={
        runs.hasNextPage ? (
          <Button
            variant="soft"
            label={t('runs.older')}
            busy={runs.isFetchingNextPage}
            onPress={loadOlder}
          />
        ) : undefined
      }
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={pullToRefresh}
          tintColor={palette.ink}
          colors={[palette.ink]}
        />
      }
    />
  );
}

function RunRow({
  workflowId,
  run,
}: {
  workflowId: string;
  run: RunPageDtoOutputItemsItem;
}) {
  const { t, i18n } = useTranslation();
  const palette = usePalette();
  return (
    <Link href={`/workflows/${workflowId}/runs/${run.id}`} asChild>
      <Pressable
        accessibilityRole="link"
        style={[styles.row, { backgroundColor: palette.surface }]}
      >
        <View style={styles.rowHead}>
          <RunStatus
            status={run.status}
            label={t(`runs.status.${run.status}`)}
          />
          <Text style={[styles.date, { color: palette.muted }]}>
            {formatDateTime(run.createdAt, i18n.language as Language)}
          </Text>
        </View>
        {run.error !== null && (
          <Text
            numberOfLines={2}
            style={[styles.error, { color: palette.muted }]}
          >
            {run.error}
          </Text>
        )}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 24, gap: 12 },
  row: { borderRadius: tokens.radius.card, padding: 16, gap: 6 },
  rowHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  date: { flexShrink: 1, fontSize: tokens.font.size.label },
  error: { fontSize: tokens.font.size.label },
});
