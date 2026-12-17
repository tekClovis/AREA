import {
  tokens,
  useGetRun,
  type Language,
  type RunDtoOutputNodesItem,
} from '@area/shared';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { usePalette } from '../../components/use-palette.ts';
import { FormError } from '../auth/form-error.tsx';
import { RunStatus } from './run-status.tsx';
import { RunsError } from './runs-error.tsx';
import {
  formatDateTime,
  formatDuration,
  isFinished,
  retryServerErrors,
  runProgress,
} from './runs.ts';

// Polling period while the run is queued or running.
const pollMs = 3000;

const monospace = Platform.select({ ios: 'Menlo', default: 'monospace' });
const semibold = String(tokens.font.weight.semibold) as '600';

// One run: when, which version, how long, then what each step did.
export function RunScreen({
  workflowId,
  runId,
}: {
  workflowId: string;
  runId: string;
}) {
  const { t, i18n } = useTranslation();
  const palette = usePalette();
  const lang = i18n.language as Language;
  const run = useGetRun(workflowId, runId, {
    query: {
      retry: retryServerErrors,
      // A finished run will not change: cached for good, no polling. A failed fetch waits
      // for "Try again".
      staleTime: (q) =>
        q.state.data !== undefined && isFinished(q.state.data.data.status)
          ? Infinity
          : 0,
      refetchInterval: (q) =>
        q.state.status === 'error' ||
        (q.state.data !== undefined && isFinished(q.state.data.data.status))
          ? false
          : pollMs,
    },
  });
  const muted = { color: palette.muted, fontSize: tokens.font.size.body };

  function retry() {
    void run.refetch();
  }

  let body;
  if (run.isError) {
    body = <RunsError error={run.error} onRetry={retry} />;
  } else if (run.data === undefined) {
    body = (
      <ActivityIndicator
        accessibilityLabel={t('runs.steps')}
        color={palette.ink}
      />
    );
  } else {
    const {
      status,
      error,
      createdAt,
      startedAt,
      finishedAt,
      nodes,
      workflowVersion,
    } = run.data.data;
    const duration = formatDuration(startedAt, finishedAt, lang);
    const { done, total, failedStep } = runProgress(nodes);
    const facts = [
      t('runs.version', { version: workflowVersion }),
      duration === null ? null : t('runs.took', { duration }),
      failedStep === null
        ? t('runs.stepsDone', { done, total })
        : t('runs.failedAt', { step: failedStep }),
    ].filter((fact) => fact !== null);
    body = (
      <>
        <View style={styles.header}>
          <Text style={[styles.title, { color: palette.ink }]}>
            {t('runs.runOf', { date: formatDateTime(createdAt, lang) })}
          </Text>
          <RunStatus status={status} label={t(`runs.status.${status}`)} />
        </View>
        <Text style={muted}>{facts.join(' · ')}</Text>
        {error !== null && <FormError>{error}</FormError>}
        <Text style={[styles.heading, { color: palette.ink }]}>
          {t('runs.steps')}
        </Text>
        {nodes.map((node, i) => (
          <StepCard key={node.nodeId} node={node} index={i + 1} />
        ))}
      </>
    );
  }

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: palette.canvas }]}
      contentContainerStyle={styles.content}
    >
      {body}
    </ScrollView>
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
  const palette = usePalette();
  return (
    <View style={[styles.card, { backgroundColor: palette.surface }]}>
      <View style={styles.row}>
        <Text style={[styles.step, { color: palette.ink }]}>
          {t('runs.step', { index, type: node.type })}
        </Text>
        <RunStatus status={node.status} label={t(`runs.node.${node.status}`)} />
      </View>
      {node.error !== null && (
        <Text style={[styles.detail, { color: palette.ink }]}>
          {node.error}
        </Text>
      )}
      {node.output !== null && (
        <>
          <Text style={[styles.detail, styles.bold, { color: palette.muted }]}>
            {t('runs.output')}
          </Text>
          <Text style={[styles.code, { color: palette.ink }]}>
            {JSON.stringify(node.output, null, 2)}
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 24, gap: 12 },
  header: { gap: 8 },
  title: {
    fontSize: tokens.font.size.heading,
    fontWeight: semibold,
  },
  heading: {
    marginTop: 8,
    fontSize: tokens.font.size.body,
    fontWeight: semibold,
  },
  card: { borderRadius: tokens.radius.card, padding: 16, gap: 10 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  step: {
    flexShrink: 1,
    fontSize: tokens.font.size.body,
    fontWeight: semibold,
  },
  detail: { fontSize: tokens.font.size.label },
  bold: { fontWeight: semibold },
  code: { fontFamily: monospace, fontSize: tokens.font.size.label },
});
