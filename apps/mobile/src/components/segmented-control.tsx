import { tokens } from '@area/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePalette } from './use-palette.ts';

type Props<T extends string> = {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
};

// Two or three tabs in a surface-coloured pill; the chosen one sits on the canvas colour.
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: Props<T>) {
  const palette = usePalette();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={[styles.track, { backgroundColor: palette.surface }]}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[
              styles.tab,
              { backgroundColor: selected ? palette.canvas : 'transparent' },
            ]}
          >
            <Text
              style={{
                color: selected ? palette.ink : palette.muted,
                fontSize: tokens.font.size.body,
                fontWeight: String(tokens.font.weight.semibold) as '600',
              }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: tokens.radius.card,
  },
  tab: {
    flex: 1,
    height: 38,
    borderRadius: tokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
