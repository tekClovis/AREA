import { logoIcon, tokens } from '@area/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from './icon.tsx';
import { usePalette } from './use-palette.ts';

// The AREA mark shared with the web (@area/shared svg/). The picture is decoration; the
// word beside it names the app.
export function Logo() {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <View style={styles.row}>
      <Icon icon={logoIcon} height={18} color={palette.ink} />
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
});
