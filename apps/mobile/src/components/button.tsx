import { tokens, type IconData } from '@area/shared';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Icon } from './icon.tsx';
import { usePalette } from './use-palette.ts';

type Props = {
  label: string;
  onPress: () => void;
  // solid: ink on canvas (the main action); soft: ink on surface.
  variant?: 'solid' | 'soft';
  // A request is running: the button is busy and ignores presses.
  busy?: boolean;
  // Drawn before the label, e.g. a brand's logo.
  icon?: IconData;
};

// Pill buttons, no borders (the Wire style).
export function Button({
  label,
  onPress,
  variant = 'solid',
  busy = false,
  icon,
}: Props) {
  const palette = usePalette();
  const solid = variant === 'solid';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: solid ? palette.ink : palette.surface,
          opacity: busy ? 0.6 : 1,
        },
      ]}
    >
      {icon !== undefined && (
        <Icon icon={icon} height={18} color={palette.ink} />
      )}
      <Text
        style={{
          color: solid ? palette.canvas : palette.ink,
          fontSize: tokens.font.size.body,
          fontWeight: String(tokens.font.weight.semibold) as '600',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 52,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: 20,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
