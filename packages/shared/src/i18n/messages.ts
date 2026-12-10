// en/fr messages, written once for web and mobile; each app sets up i18next itself.
import en from './en.json';
import fr from './fr.json';

export type Messages = typeof en;

export const messages: Record<'en' | 'fr', Messages> = { en, fr };
