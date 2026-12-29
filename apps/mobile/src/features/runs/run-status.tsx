import {
  tokens,
  type RunDtoOutputNodesItemStatus,
  type RunDtoOutputStatus,
} from '@area/shared';
import { StyleSheet, Text, View } from 'react-native';
import { usePalette } from '../../components/use-palette.ts';

type Status = RunDtoOutputStatus | RunDtoOutputNodesItemStatus;

// A run or step status: a dot, then its label. The Wire style has no hues, so the dot is
// filled ink for a failure (as in the mock), an ink ring when done, muted otherwise.
export function RunStatus({
  status,
  label,
}: {
  status: Status;
  label: string;
}) {
  const palette = usePalette();
  const ended = status === 'failed' || status === 'succeeded';
  const dot = {
    backgroundColor:
      status === 'succeeded'
        ? 'transparent'
        : ended
          ? palette.ink
          : palette.muted,
    borderColor: ended ? palette.ink : palette.muted,
  };
  return (
    <View style={styles.row}>
      <View style={[styles.dot, dot]} />
      <Text style={[styles.label, { color: palette.ink }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  label: {
    fontSize: tokens.font.size.label,
    fontWeight: String(tokens.font.weight.semibold) as '600',
  },
});
