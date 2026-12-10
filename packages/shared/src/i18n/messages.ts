// en/fr messages, written once for web and mobile; each app sets up i18next itself.
import en from './en.json';
import fr from './fr.json';
import type { Language } from './languages.ts';

export * from './languages.ts';

export type Messages = typeof en;

export const messages: Record<Language, Messages> = { en, fr };
