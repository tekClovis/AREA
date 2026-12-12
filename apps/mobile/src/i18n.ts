// en/fr from @area/shared; the mobile app only chooses and remembers the language.
import { languageNames, messages, type Language } from '@area/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

const STORAGE_KEY = 'language';

function isLanguage(value: string | null | undefined): value is Language {
  return value != null && Object.hasOwn(languageNames, value);
}

// The saved choice, else the device's language if supported, else English.
export function pickLanguage(
  saved: string | null,
  device: string | null | undefined,
): Language {
  if (isLanguage(saved)) return saved;
  const code = device?.toLowerCase();
  return isLanguage(code) ? code : 'en';
}

async function savedLanguage(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(STORAGE_KEY);
  } catch (err) {
    // Unreadable storage must not keep the app on its splash screen.
    console.warn('Could not read the saved language', err);
    return null;
  }
}

export async function initI18n(): Promise<void> {
  const lng = pickLanguage(
    await savedLanguage(),
    getLocales()[0]?.languageCode,
  );
  await i18next.use(initReactI18next).init({
    resources: {
      en: { translation: messages.en },
      fr: { translation: messages.fr },
    },
    lng,
    fallbackLng: 'en',
    // React Native renders text, not HTML: nothing to escape.
    interpolation: { escapeValue: false },
  });
}

// The switch applies even if remembering it fails: the language then lasts until restart.
export async function changeLanguage(lang: Language): Promise<void> {
  await i18next.changeLanguage(lang);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, lang);
  } catch (err) {
    console.warn('Could not save the language', err);
  }
}
