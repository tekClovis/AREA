// Adding a language means adding its code here; the compiler then asks for its mail text.
export const LOCALES = ['en', 'fr'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

function isLocale(tag: string): tag is Locale {
  return (LOCALES as readonly string[]).includes(tag);
}

// A real header is far shorter; the cap bounds the work on a hostile one.
const MAX_HEADER_LENGTH = 1000;

// Highest-q tag whose primary subtag we translate; ties go to the earlier tag.
export function pickLocale(acceptLanguage: string | undefined): Locale {
  let best: Locale = DEFAULT_LOCALE;
  let bestQ = 0;
  for (const part of (acceptLanguage ?? '')
    .slice(0, MAX_HEADER_LENGTH)
    .split(',')) {
    const [tag = '', ...params] = part.split(';');
    const [primary = ''] = tag.trim().toLowerCase().split('-');
    if (!isLocale(primary)) continue;
    const qParam = params.find((p) => p.trim().toLowerCase().startsWith('q='));
    const q = qParam ? Number(qParam.trim().slice(2)) : 1;
    if (!Number.isFinite(q) || q <= bestQ) continue;
    best = primary;
    bestQ = q;
  }
  return best;
}
