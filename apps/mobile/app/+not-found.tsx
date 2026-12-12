import { tokens } from '@area/shared';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { usePalette } from '../src/components/use-palette.ts';

export default function NotFound() {
  const { t } = useTranslation();
  const palette = usePalette();

  return (
    <View style={[styles.screen, { backgroundColor: palette.canvas }]}>
      <Text style={{ color: palette.ink, fontSize: tokens.font.size.heading }}>
        {t('notFound.title')}
      </Text>
      <Text style={{ color: palette.muted, fontSize: tokens.font.size.body }}>
        {t('notFound.body')}
      </Text>
      <Link
        href="/"
        style={{ color: palette.ink, fontSize: tokens.font.size.body }}
      >
        {t('notFound.home')}
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12 },
});
