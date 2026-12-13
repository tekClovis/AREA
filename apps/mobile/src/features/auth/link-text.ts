// Splits "…or <link>use a different address</link>." around its link. `Trans` cannot do it:
// its HTML parser treats `<link>` as a void element (like the one in <head>), so the label
// ends up outside the link. The messages live in @area/shared, so they are read as they are.
export type LinkText = { before: string; label: string; after: string };

export function splitLink(text: string): LinkText | null {
  const parts = text.split(/<\/?link>/);
  if (parts.length !== 3) return null;
  const [before, label, after] = parts as [string, string, string];
  return { before, label, after };
}
