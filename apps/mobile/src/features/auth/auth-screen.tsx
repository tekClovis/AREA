import { tokens } from '@area/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Logo } from '../../components/logo.tsx';
import { SegmentedControl } from '../../components/segmented-control.tsx';
import { usePalette } from '../../components/use-palette.ts';
import { useServerAddress } from '../settings/use-server-address.ts';
import { GoogleButton } from './google-button.tsx';
import { LoginForm } from './login-form.tsx';
import { RegisterForm } from './register-form.tsx';

export type AuthMode = 'sign-in' | 'register';

type Props = {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  onRegistered: (email: string) => void;
  onOpenSettings: () => void;
};

// One screen, two tabs (mock "sign-in", web app): sign in or create an account. The server
// address is reachable from here because nothing works until it points at a server.
export function AuthScreen({
  mode,
  onModeChange,
  onRegistered,
  onOpenSettings,
}: Props) {
  const { t } = useTranslation();
  const palette = usePalette();
  const address = useServerAddress();
  const key = mode === 'sign-in' ? 'signIn' : 'register';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.canvas }]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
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
          {t(`auth.${key}.title`)}
        </Text>
        <Text style={{ color: palette.muted, fontSize: tokens.font.size.body }}>
          {t(`auth.${key}.subtitle`)}
        </Text>
        <View style={styles.tabs}>
          <SegmentedControl<AuthMode>
            label={t('auth.tabs.label')}
            value={mode}
            options={[
              { value: 'sign-in', label: t('auth.tabs.signIn') },
              { value: 'register', label: t('auth.tabs.register') },
            ]}
            onChange={onModeChange}
          />
        </View>
        <GoogleButton />
        {mode === 'sign-in' ? (
          <LoginForm />
        ) : (
          <RegisterForm onRegistered={onRegistered} />
        )}
        <View style={styles.footer}>
          <Text
            style={{ color: palette.muted, fontSize: tokens.font.size.label }}
          >
            {t('home.serverAddress', { address })}
          </Text>
          <Pressable accessibilityRole="link" onPress={onOpenSettings}>
            <Text
              style={{
                color: palette.ink,
                fontSize: tokens.font.size.label,
                fontWeight: String(tokens.font.weight.semibold) as '600',
              }}
            >
              {t('home.settings')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 24, gap: 10 },
  title: { marginTop: 32 },
  tabs: { marginTop: 14, marginBottom: 10 },
  footer: { marginTop: 28, alignItems: 'center', gap: 6 },
});
