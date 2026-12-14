import { tokens } from '@area/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { usePalette } from './use-palette.ts';

// Two plugs joined by a wire (mock/style/wire.html), drawn with views: no SVG dependency.
// The picture is decoration; the word beside it names the app.
export function Logo() {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <View style={styles.row}>
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={styles.mark}
      >
        <View style={[styles.filled, { backgroundColor: palette.ink }]} />
        <View style={[styles.wire, { backgroundColor: palette.ink }]} />
        <View style={[styles.hollow, { borderColor: palette.ink }]} />
      </View>
      <Text
        accessibilityRole="header"
        style={{
          color: palette.ink,
          fontSize: tokens.font.size.heading,
          fontWeight: String(tokens.font.weight.semibold) as '600',
        }}
      >
        {t('app.name')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mark: { flexDirection: 'row', alignItems: 'center' },
  filled: { width: 16, height: 16, borderRadius: tokens.radius.pill },
  wire: { width: 8, height: 2 },
  hollow: {
    width: 14,
    height: 14,
    borderRadius: tokens.radius.pill,
    borderWidth: 2,
  },
});
