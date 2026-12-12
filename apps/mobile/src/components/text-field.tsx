import { tokens } from '@area/shared';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { usePalette } from './use-palette.ts';

type Props = Omit<TextInputProps, 'style'> & {
  label: string;
  // Shown under the field, muted.
  hint?: string;
  // Already translated; read out as soon as it appears.
  error?: string;
};

// A labelled field on a surface-coloured card, no border (the Wire style).
export function TextField({ label, hint, error, ...input }: Props) {
  const palette = usePalette();
  return (
    <View style={styles.field}>
      <Text style={{ color: palette.ink, fontSize: tokens.font.size.label }}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={palette.muted}
        {...input}
        style={[
          styles.input,
          { backgroundColor: palette.surface, color: palette.ink },
        ]}
      />
      {hint !== undefined && error === undefined && (
        <Text
          style={{ color: palette.muted, fontSize: tokens.font.size.label }}
        >
          {hint}
        </Text>
      )}
      {error !== undefined && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: palette.ink, fontSize: tokens.font.size.label }}
        >
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  input: {
    height: 52,
    borderRadius: tokens.radius.card,
    paddingHorizontal: 18,
    fontSize: tokens.font.size.body,
  },
});
