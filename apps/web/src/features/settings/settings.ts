import type { MantineColorScheme } from '@mantine/core';

// The settings page's theme choices, in the mock's order; `auto` follows the device.
export const COLOR_SCHEMES = [
  'light',
  'dark',
  'auto',
] as const satisfies readonly MantineColorScheme[];

export function isColorScheme(value: string): value is MantineColorScheme {
  return (COLOR_SCHEMES as readonly string[]).includes(value);
}

// The header avatar: the account has an email but no name.
export function avatarLetter(email: string): string {
  return email.charAt(0).toUpperCase() || '?';
}

// The account changes only by a Google link (page reload) or unlink (invalidates it): fetch once.
// No retry: a 401 is already refreshed and replayed by the shared client.
export const ME_QUERY = { query: { staleTime: Infinity, retry: false } };
