import en from './en.json' with { type: 'json' };
import fr from './fr.json' with { type: 'json' };

export const resources = {
  en: { translation: en },
  fr: { translation: fr },
} as const;

export type ProblemType = keyof typeof en.errors;
export type OAuthErrorKey = keyof typeof en.oauthErrors;

export function problemMessageKey(type: string): string {
  const slug = type.replace(/^\/errors\//, '');
  return slug in en.errors ? `errors.${slug}` : 'errors.internal';
}

export function oauthErrorMessageKey(key: string): string {
  return key in en.oauthErrors
    ? `oauthErrors.${key}`
    : 'oauthErrors.provider-error';
}
