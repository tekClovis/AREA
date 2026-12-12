import { useResendConfirmation, tokens } from '@area/shared';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/button.tsx';
import { Logo } from '../../components/logo.tsx';
import { usePalette } from '../../components/use-palette.ts';
import { FormError } from './form-error.tsx';
import { splitLink } from './link-text.ts';
import { toFormProblem } from './problem.ts';

type Props = {
  email: string;
  onGoToSignIn: () => void;
  // Back to "Create account", for an address typed wrong.
  onUseAnotherAddress: () => void;
};

// "We sent a link to <email>": the screen after registering, with a way to send it again.
// The link is opened from the mail, on any device (the web app finishes the confirmation).
export function ConfirmEmailScreen({
  email,
  onGoToSignIn,
  onUseAnotherAddress,
}: Props) {
  const { t } = useTranslation();
  const palette = usePalette();
  const resend = useResendConfirmation();
  const [resent, setResent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onResend(): Promise<void> {
    setResent(false);
    setError(null);
    try {
      await resend.mutateAsync({ data: { email } });
      setResent(true);
    } catch (err) {
      setError(toFormProblem(err, []).root ?? 'errors.internal');
    }
  }

  const noEmail = splitLink(t('auth.confirmEmail.noEmail'));
  const bold = {
    color: palette.ink,
    fontWeight: String(tokens.font.weight.semibold) as '600',
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.canvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Logo />
        <Text
          accessibilityRole="header"
          style={[
            styles.title,
            {
              color: palette.ink,
              fontSize: tokens.font.size.title,
              fontWeight: String(tokens.font.weight.semibold) as '600',
            },
          ]}
        >
          {t('auth.confirmEmail.title')}
        </Text>
        <Text style={{ color: palette.muted, fontSize: tokens.font.size.body }}>
          <Trans
            i18nKey="auth.confirmEmail.body"
            values={{ email }}
            components={{ strong: <Text style={bold} /> }}
          />
        </Text>
        {resent && (
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: palette.ink, fontSize: tokens.font.size.body }}
          >
            {t('auth.confirmEmail.resent')}
          </Text>
        )}
        {error !== null && <FormError>{t(error)}</FormError>}
        <View style={styles.actions}>
          <Button
            variant="soft"
            label={t('auth.confirmEmail.resend')}
            busy={resend.isPending}
            onPress={() => void onResend()}
          />
          <Button
            label={t('auth.confirmEmail.goToSignIn')}
            onPress={onGoToSignIn}
          />
        </View>
        <Text
          style={{ color: palette.muted, fontSize: tokens.font.size.label }}
        >
          {noEmail === null ? (
            t('auth.confirmEmail.noEmail')
          ) : (
            <>
              {noEmail.before}
              <Text
                accessibilityRole="link"
                onPress={onUseAnotherAddress}
                style={bold}
              >
                {noEmail.label}
              </Text>
              {noEmail.after}
            </>
          )}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 24, gap: 14 },
  title: { marginTop: 32 },
  actions: { gap: 10, marginTop: 14 },
});
