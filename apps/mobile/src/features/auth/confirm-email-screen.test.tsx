import { setBaseUrl, setHeaders } from '@area/shared';
import storage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';
import { initI18n } from '../../i18n.ts';
import { queryClient } from '../../query-client.ts';
import { problem, sent } from '../../test/http.ts';
import { renderWithClient } from '../../test/render.tsx';
import { ConfirmEmailScreen } from './confirm-email-screen.tsx';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en' }],
}));

let fetchMock: jest.Mock;
const onGoToSignIn = jest.fn();
const onUseAnotherAddress = jest.fn();

beforeEach(async () => {
  await storage.clear();
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock;
  setBaseUrl('http://api.test');
  setHeaders(() => ({}));
  await initI18n();
  onGoToSignIn.mockClear();
  onUseAnotherAddress.mockClear();
});

afterEach(() => {
  queryClient.clear();
  jest.restoreAllMocks();
});

const renderScreen = () =>
  renderWithClient(
    <ConfirmEmailScreen
      email="jo@example.com"
      onGoToSignIn={onGoToSignIn}
      onUseAnotherAddress={onUseAnotherAddress}
    />,
  );

it('names the address the link was sent to', async () => {
  await renderScreen();
  expect(screen.getByText('Confirm your email')).toBeTruthy();
  expect(screen.getByText('jo@example.com')).toBeTruthy();
});

it('goes to the sign-in screen', async () => {
  await renderScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Go to sign in' }));
  expect(onGoToSignIn).toHaveBeenCalled();
});

it('goes back to create the account with another address', async () => {
  await renderScreen();
  await fireEvent.press(
    screen.getByRole('link', { name: 'use a different address' }),
  );
  expect(onUseAnotherAddress).toHaveBeenCalled();
});

it('sends the link again and says so', async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  await renderScreen();
  await fireEvent.press(
    screen.getByRole('button', { name: 'Resend the link' }),
  );
  expect(
    await screen.findByText(
      'If this account is waiting for confirmation, a new link is on its way.',
    ),
  ).toBeTruthy();
  expect(sent(fetchMock.mock.calls[0])).toMatchObject({
    url: 'http://api.test/api/auth/confirm/resend',
    body: { email: 'jo@example.com' },
  });
});

it('says so when it cannot be sent again, and clears the message on the next try', async () => {
  fetchMock
    .mockResolvedValueOnce(problem(429, 'rate-limited'))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  await renderScreen();
  await fireEvent.press(
    screen.getByRole('button', { name: 'Resend the link' }),
  );
  expect(
    await screen.findByText('Too many attempts. Wait a minute and try again.'),
  ).toBeTruthy();
  await fireEvent.press(
    screen.getByRole('button', { name: 'Resend the link' }),
  );
  expect(
    await screen.findByText(
      'If this account is waiting for confirmation, a new link is on its way.',
    ),
  ).toBeTruthy();
  expect(
    screen.queryByText('Too many attempts. Wait a minute and try again.'),
  ).toBeNull();
});

it('shows a generic message when the server cannot be reached', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  await renderScreen();
  await fireEvent.press(
    screen.getByRole('button', { name: 'Resend the link' }),
  );
  expect(
    await screen.findByText(
      'Something went wrong on our side. Please try again later.',
    ),
  ).toBeTruthy();
});
