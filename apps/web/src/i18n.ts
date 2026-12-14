// en/fr from @area/shared; the web app only chooses and remembers the language.
import { languageNames, messages, type Language } from '@area/shared';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

const STORAGE_KEY = 'language';

function isLanguage(value: string | null | undefined): value is Language {
  return value != null && Object.hasOwn(languageNames, value);
}

// The saved choice, else the browser's language if supported, else English.
export function pickLanguage(
  saved: string | null,
  browser: string | undefined,
): Language {
  if (isLanguage(saved)) return saved;
  const prefix = browser?.slice(0, 2).toLowerCase();
  return isLanguage(prefix) ? prefix : 'en';
}

export async function initI18n(): Promise<void> {
  const lng = pickLanguage(
    localStorage.getItem(STORAGE_KEY),
    navigator.language,
  );
  await i18next.use(initReactI18next).init({
    resources: {
      en: { translation: messages.en },
      fr: { translation: messages.fr },
    },
    lng,
    fallbackLng: 'en',
    // React escapes already.
    interpolation: { escapeValue: false },
  });
  document.documentElement.lang = lng;
}

export async function changeLanguage(lang: Language): Promise<void> {
  await i18next.changeLanguage(lang);
  localStorage.setItem(STORAGE_KEY, lang);
  document.documentElement.lang = lang;
}
