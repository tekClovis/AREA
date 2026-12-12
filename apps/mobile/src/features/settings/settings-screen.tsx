import { languageNames, tokens, type Language } from '@area/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePalette } from '../../components/use-palette.ts';
import { changeLanguage } from '../../i18n.ts';
import { ColorSchemeToggle } from './color-scheme-toggle.tsx';
import { saveServerAddress } from './server-address.ts';
import { useServerAddress } from './use-server-address.ts';

type Status = 'idle' | 'invalid' | 'saved' | 'saveFailed';

const statusKey = {
  invalid: 'settings.serverAddress.invalid',
  saved: 'settings.serverAddress.saved',
  saveFailed: 'settings.serverAddress.saveFailed',
} as const;

export function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const palette = usePalette();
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
    <View style={[styles.screen, { backgroundColor: palette.canvas }]}>
      <Text style={text}>{t('settings.serverAddress.label')}</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 8 },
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
