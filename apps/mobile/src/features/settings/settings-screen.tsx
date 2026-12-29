import { languageNames, tokens, useGetMe, type Language } from '@area/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../components/button.tsx';
import { usePalette } from '../../components/use-palette.ts';
import { changeLanguage } from '../../i18n.ts';
import { FormError } from '../auth/form-error.tsx';
import { LogoutButton } from '../auth/logout-button.tsx';
import { useSession } from '../auth/use-session.ts';
import { ColorSchemeToggle } from './color-scheme-toggle.tsx';
import { saveServerAddress } from './server-address.ts';
import { useServerAddress } from './use-server-address.ts';

type Status = 'idle' | 'invalid' | 'saved' | 'saveFailed';

const statusKey = {
  invalid: 'settings.serverAddress.invalid',
  saved: 'settings.serverAddress.saved',
  saveFailed: 'settings.serverAddress.saveFailed',
} as const;

// The account changes only from the web (Google link): fetch once. No retry: a 401 is
// already refreshed and replayed by the shared client.
const ME_QUERY = { query: { staleTime: Infinity, retry: false } };

// Mounted only when signed in: Settings is reachable signed out too (the server address is
// needed to sign in), and /me must not be asked without a session.
function Account() {
  const { t } = useTranslation();
  const palette = usePalette();
  const me = useGetMe(ME_QUERY);

  if (me.isPending) {
    return (
      <ActivityIndicator
        accessibilityLabel={t('settings.account.title')}
        color={palette.ink}
      />
    );
  }
  if (me.isError) {
    return (
      <>
        <FormError>{t('settings.account.loadError')}</FormError>
        <Button
          variant="soft"
          label={t('settings.account.retry')}
          onPress={() => void me.refetch()}
        />
      </>
    );
  }
  return (
    <Text style={[styles.email, { color: palette.ink }]}>
      {me.data.data.email}
    </Text>
  );
}

export function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const palette = usePalette();
  const signedIn = useSession().status === 'signed-in';
  const [value, setValue] = useState(useServerAddress());
  const [status, setStatus] = useState<Status>('idle');

  async function save(): Promise<void> {
    try {
      const saved = await saveServerAddress(value);
      if (saved === null) {
        setStatus('invalid');
        return;
      }
      setValue(saved);
      setStatus('saved');
    } catch (err) {
      console.warn('Could not save the server address', err);
      setStatus('saveFailed');
    }
  }

  const text = { color: palette.ink, fontSize: tokens.font.size.body };
  const muted = { color: palette.muted, fontSize: tokens.font.size.label };

  return (
    <ScrollView
      style={{ backgroundColor: palette.canvas }}
      contentContainerStyle={styles.screen}
      // Else the first tap on Save only closes the keyboard.
      keyboardShouldPersistTaps="handled"
    >
      {signedIn && (
        <>
          <Text style={text}>{t('settings.account.title')}</Text>
          <Account />
        </>
      )}

      <Text style={[text, signedIn && styles.section]}>
        {t('settings.serverAddress.label')}
      </Text>
      <TextInput
        accessibilityLabel={t('settings.serverAddress.label')}
        value={value}
        onChangeText={(next) => {
          setValue(next);
          setStatus('idle');
        }}
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.field, text, { backgroundColor: palette.surface }]}
      />
      <Text style={muted}>{t('settings.serverAddress.hint')}</Text>
      {status !== 'idle' && (
        <Text accessibilityLiveRegion="polite" style={text}>
          {t(statusKey[status])}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        onPress={save}
        style={[styles.button, { backgroundColor: palette.ink }]}
      >
        <Text
          style={{ color: palette.canvas, fontSize: tokens.font.size.body }}
        >
          {t('settings.save')}
        </Text>
      </Pressable>

      <Text style={[text, styles.section]}>{t('language.label')}</Text>
      <View accessibilityRole="radiogroup" style={styles.row}>
        {(Object.keys(languageNames) as Language[]).map((lang) => {
          const checked = i18n.language === lang;
          return (
            <Pressable
              key={lang}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              onPress={() => changeLanguage(lang)}
              style={[
                styles.button,
                {
                  backgroundColor: checked ? palette.ink : palette.surface,
                },
              ]}
            >
              <Text
                style={{
                  color: checked ? palette.canvas : palette.ink,
                  fontSize: tokens.font.size.body,
                }}
              >
                {languageNames[lang]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[text, styles.section]}>{t('colorScheme.label')}</Text>
      <ColorSchemeToggle />

      {signedIn && (
        <View style={styles.section}>
          <LogoutButton />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 24, gap: 8 },
  email: {
    fontSize: tokens.font.size.body,
    fontWeight: String(tokens.font.weight.semibold) as '600',
  },
  field: {
    borderRadius: tokens.radius.card,
    paddingHorizontal: 16,
    height: 48,
  },
  button: {
    borderRadius: tokens.radius.pill,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: 'center',
  },
  section: { marginTop: 24 },
  row: { flexDirection: 'row', gap: 8 },
});
