// The workflow list's logic: the server's summaries carry no nodes, so a card shows only
// what they hold (api.md §2).
import type { Language } from '@area/shared';

// One formatter per language: building one resolves locale data, formatting is cheap.
const formatters = new Map<Language, Intl.DateTimeFormat>();

// The card's last-change date, in the page's language.
export function formatDate(iso: string, lang: Language): string {
  let formatter = formatters.get(lang);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });
    formatters.set(lang, formatter);
  }
  return formatter.format(new Date(iso));
}
