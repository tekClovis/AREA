import { googleIcon } from '@area/shared';
import storage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { openAuthSessionAsync, WebBrowserResultType } from 'expo-web-browser';
import { GoogleButton } from '../features/auth/google-button.tsx';
import { initI18n } from '../i18n.ts';

jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: jest.fn(),
  WebBrowserResultType: { CANCEL: 'cancel' },
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { BASE64: 'base64' },
  getRandomBytes: () => new Uint8Array(32),
  digestStringAsync: async () =>
    'Y2hhbGxlbmdlLWNoYWxsZW5nZS1jaGFsbGVuZ2UtY2hhbGxlbmdl',
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en' }],
}));

const REFUSED = 'Access was refused, so nothing changed.';

beforeEach(async () => {
  await storage.clear();
  await initI18n();
});

afterEach(() => {
  jest.mocked(openAuthSessionAsync).mockReset();
});

function pressGoogle() {
  return fireEvent.press(
    screen.getByRole('button', { name: 'Continue with Google' }),
  );
}

it('offers Google above the email form', async () => {
  await render(<GoogleButton />);
  expect(
    screen.getByRole('button', { name: 'Continue with Google' }),
  ).toBeTruthy();
  expect(screen.getByText('or with your email')).toBeTruthy();
});

it('draws the Google logo', async () => {
  await render(<GoogleButton />);
  const drawing = JSON.stringify(screen.toJSON());
  for (const shape of googleIcon.shapes) {
    expect(drawing).toContain(JSON.stringify('d' in shape && shape.d));
  }
});

it('shows why the sign-in failed', async () => {
  jest.mocked(openAuthSessionAsync).mockResolvedValueOnce({
    type: 'success',
    url: 'area://callback?error=access-denied',
  });
  await render(<GoogleButton />);
  await pressGoogle();
  expect(await screen.findByText(REFUSED)).toBeTruthy();
});

it('shows nothing when the browser is closed, and clears an old error', async () => {
  jest
    .mocked(openAuthSessionAsync)
    .mockResolvedValueOnce({
      type: 'success',
      url: 'area://callback?error=access-denied',
    })
    .mockResolvedValueOnce({ type: WebBrowserResultType.CANCEL });
  await render(<GoogleButton />);
  await pressGoogle();
  await screen.findByText(REFUSED);
  await pressGoogle();
  expect(screen.queryByText(REFUSED)).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('is in French when the app is', async () => {
  await storage.setItem('language', 'fr');
  await initI18n();
  await render(<GoogleButton />);
  expect(
    screen.getByRole('button', { name: 'Continuer avec Google' }),
  ).toBeTruthy();
  expect(screen.getByText('ou avec votre e-mail')).toBeTruthy();
});
