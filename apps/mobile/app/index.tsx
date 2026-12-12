import { tokens } from '@area/shared';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { usePalette } from '../src/components/use-palette.ts';
import { useServerAddress } from '../src/features/settings/use-server-address.ts';

// Placeholder until #77/#78 give the app real content.
export default function Home() {
  const { t } = useTranslation();
  const palette = usePalette();
  const address = useServerAddress();

  return (
    <View style={[styles.screen, { backgroundColor: palette.canvas }]}>
      <Text style={{ color: palette.ink, fontSize: tokens.font.size.title }}>
        {t('app.name')}
      </Text>
      <Text style={{ color: palette.muted, fontSize: tokens.font.size.body }}>
        {t('home.serverAddress', { address })}
      </Text>
      <Link
        href="/settings"
        style={{ color: palette.ink, fontSize: tokens.font.size.body }}
      >
        {t('home.settings')}
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12 },
});
