import { googleIcon, tokens } from '@area/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../components/button.tsx';
import { usePalette } from '../../components/use-palette.ts';
import { FormError } from './form-error.tsx';
import { signInWithGoogle } from './google-sign-in.ts';

// "Continue with Google", then the divider before the email form, as on the web.
export function GoogleButton() {
  const { t } = useTranslation();
  const palette = usePalette();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPress() {
    setError(null);
    setBusy(true);
    const failure = await signInWithGoogle();
    setBusy(false);
    setError(failure);
  }

  return (
    <View style={styles.block}>
      <Button
        variant="soft"
        icon={googleIcon}
        label={t('auth.google.continue')}
        busy={busy}
        onPress={() => void onPress()}
      />
      {error !== null && <FormError>{t(error)}</FormError>}
      <View style={styles.divider}>
        <View style={[styles.line, { backgroundColor: palette.muted }]} />
        <Text style={[styles.or, { color: palette.muted }]}>
          {t('auth.google.or')}
        </Text>
        <View style={[styles.line, { backgroundColor: palette.muted }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 14, marginBottom: 6 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  or: { fontSize: tokens.font.size.label },
});
