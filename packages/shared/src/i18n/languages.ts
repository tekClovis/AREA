// Each language named in itself, so a reader finds theirs whatever the current one.
export const languageNames = { en: 'English', fr: 'Français' } as const;

export type Language = keyof typeof languageNames;
