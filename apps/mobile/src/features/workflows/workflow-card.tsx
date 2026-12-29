import {
  tokens,
  useSetWorkflowEnabled,
  type Language,
  type WorkflowSummaryDtoOutput,
} from '@area/shared';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { usePalette } from '../../components/use-palette.ts';
import { formatDate } from './workflows.ts';

type Props = {
  workflow: WorkflowSummaryDtoOutput;
  // Refreshes the list once the request ends, whatever its result.
  onSettled: () => Promise<unknown>;
  onError: (err: unknown) => void;
  // The list is being pulled down: the switch waits for the fresh state.
  disabled: boolean;
};

// One workflow, as in the mobile "workflows" mock: name and on/off switch, then its state.
// Each card owns its request, so several can run at once. Tapping the name or state opens
// the workflow's runs; the switch sits outside that link so toggling does not navigate.
export function WorkflowCard({
  workflow,
  onSettled,
  onError,
  disabled,
}: Props) {
  const { t, i18n } = useTranslation();
  const palette = usePalette();
  const { id, name, enabled, updatedAt } = workflow;
  const toggle = useSetWorkflowEnabled({
    mutation: { onError: reportError, onSettled },
  });

  // 404: deleted elsewhere, the refreshed list says so.
  function reportError(err: { status?: number }) {
    if (err.status !== 404) onError(err);
  }

  function onValueChange(value: boolean) {
    toggle.mutate({ id, data: { enabled: value } });
  }

  // Shows the requested state while the request runs.
  let shownEnabled = enabled;
  if (toggle.isPending) shownEnabled = toggle.variables.data.enabled;
  let nameColor: string = palette.muted;
  let state = 'workflows.paused';
  if (shownEnabled) {
    nameColor = palette.ink;
    state = 'workflows.on';
  }
  const date = formatDate(updatedAt, i18n.language as Language);

  return (
    <View style={[styles.card, { backgroundColor: palette.surface }]}>
      <Link href={`/workflows/${id}`} asChild>
        <Pressable accessibilityRole="link" style={styles.open}>
          <Text numberOfLines={1} style={[styles.name, { color: nameColor }]}>
            {name}
          </Text>
          <View style={styles.row}>
            <Text
              numberOfLines={1}
              style={[styles.detail, { color: palette.ink }]}
            >
              {t('workflows.updated', { date })}
            </Text>
            <Text style={[styles.detail, { color: palette.muted }]}>
              {t(state)}
            </Text>
          </View>
        </Pressable>
      </Link>
      <Switch
        accessibilityLabel={t('workflows.running', { name })}
        value={shownEnabled}
        disabled={disabled || toggle.isPending}
        onValueChange={onValueChange}
        trackColor={{ false: palette.muted, true: palette.ink }}
        thumbColor={palette.canvas}
        ios_backgroundColor={palette.muted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: tokens.radius.card,
    padding: 16,
    gap: 12,
  },
  open: { flex: 1, gap: 14 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  name: {
    flexShrink: 1,
    fontSize: tokens.font.size.body,
    fontWeight: String(tokens.font.weight.semibold) as '600',
  },
  detail: { flexShrink: 1, fontSize: tokens.font.size.label },
});
