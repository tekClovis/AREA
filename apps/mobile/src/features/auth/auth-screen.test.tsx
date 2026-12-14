import { setBaseUrl, setHeaders } from '@area/shared';
import storage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { initI18n } from '../../i18n.ts';
import { queryClient } from '../../query-client.ts';
import {
  json,
  problem,
  session as sessionBody,
  sent,
} from '../../test/http.ts';
import { savedToken, useMemorySecureStore } from '../../test/secure-store.ts';
import { renderWithClient } from '../../test/render.tsx';
import { loadServerAddress } from '../settings/server-address.ts';
import { AuthScreen, type AuthMode } from './auth-screen.tsx';
import { getSession, refreshSession } from './session.ts';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en' }],
}));

let store: Map<string, string>;
let fetchMock: jest.Mock;
const onRegistered = jest.fn();
const onOpenSettings = jest.fn();

// The route keeps the mode in the URL; here, in state.
function Harness({ initial = 'sign-in' }: { initial?: AuthMode }) {
  const [mode, setMode] = useState<AuthMode>(initial);
  return (
    <AuthScreen
      mode={mode}
      onModeChange={setMode}
      onRegistered={onRegistered}
      onOpenSettings={onOpenSettings}
    />
  );
}

beforeEach(async () => {
  await storage.clear();
  store = useMemorySecureStore();
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock;
  await loadServerAddress();
  setBaseUrl('http://api.test');
  setHeaders(() => ({}));
  await initI18n();
  await refreshSession(); // signed out
  onRegistered.mockClear();
  onOpenSettings.mockClear();
});

afterEach(() => {
  queryClient.clear();
  jest.restoreAllMocks();
});

async function fill(label: string, value: string): Promise<void> {
  await fireEvent.changeText(screen.getByLabelText(label), value);
}

async function press(name: string): Promise<void> {
  await fireEvent.press(screen.getByRole('button', { name }));
}

describe('sign in', () => {
  it('shows the title, the subtitle and the server address from @area/shared', async () => {
    await renderWithClient(<Harness />);
    expect(screen.getByText('Sign in to AREA')).toBeTruthy();
    expect(
      screen.getByText(
        'Build workflows here. Follow them on the go with the AREA app.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Server: http://localhost:8080')).toBeTruthy();
  });

  it('signs in and keeps both tokens', async () => {
    fetchMock.mockResolvedValueOnce(sessionBody('a1', 'r1'));
    await renderWithClient(<Harness />);
    await fill('Email', 'jo@example.com');
    await fill('Password', 'whatever');
    await press('Sign in');
    await screen.findByRole('button', { name: 'Sign in' });
    await jest.requireActual('react').act(async () => {});
    expect(sent(fetchMock.mock.calls[0])).toMatchObject({
      url: 'http://api.test/api/auth/login',
      method: 'POST',
      body: { email: 'jo@example.com', password: 'whatever' },
    });
    expect(getSession()).toEqual({ status: 'signed-in', accessToken: 'a1' });
    expect(store.get('refreshToken')).toBe(savedToken('r1'));
  });

  it('asks for both fields without calling the server', async () => {
    await renderWithClient(<Harness />);
    await press('Sign in');
    expect(await screen.findByText('Enter your email address.')).toBeTruthy();
    expect(screen.getByText('Enter your password.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('says so for a wrong password', async () => {
    fetchMock.mockResolvedValueOnce(problem(401, 'invalid-credentials'));
    await renderWithClient(<Harness />);
    await fill('Email', 'jo@example.com');
    await fill('Password', 'nope');
    await press('Sign in');
    expect(
      await screen.findByText('Incorrect email or password.'),
    ).toBeTruthy();
    expect(getSession().status).toBe('signed-out');
  });

  it('says so when the email is not confirmed yet', async () => {
    fetchMock.mockResolvedValueOnce(problem(403, 'email-not-confirmed'));
    await renderWithClient(<Harness />);
    await fill('Email', 'jo@example.com');
    await fill('Password', 'whatever');
    await press('Sign in');
    expect(
      await screen.findByText(
        'Please confirm your email address before logging in.',
      ),
    ).toBeTruthy();
  });

  it('shows a generic message when the server cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    await renderWithClient(<Harness />);
    await fill('Email', 'jo@example.com');
    await fill('Password', 'whatever');
    await press('Sign in');
    expect(
      await screen.findByText(
        'Something went wrong on our side. Please try again later.',
      ),
    ).toBeTruthy();
  });

  it('shows the message in French when the app is', async () => {
    await initI18n.call(null);
    await storage.setItem('language', 'fr');
    await initI18n();
    fetchMock.mockResolvedValueOnce(problem(429, 'rate-limited'));
    await renderWithClient(<Harness />);
    expect(screen.getByText('Connexion à AREA')).toBeTruthy();
    await fill('Adresse e-mail', 'jo@example.com');
    await fill('Mot de passe', 'whatever');
    await press('Se connecter');
    expect(
      await screen.findByText(
        'Trop de tentatives. Attendez une minute et réessayez.',
      ),
    ).toBeTruthy();
  });

  it('opens the settings', async () => {
    await renderWithClient(<Harness />);
    await fireEvent.press(screen.getByRole('link', { name: 'Settings' }));
    expect(onOpenSettings).toHaveBeenCalled();
  });
});

describe('create account', () => {
  async function openRegister(): Promise<void> {
    await renderWithClient(<Harness />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Create account' }));
  }

  it('switches tabs', async () => {
    await openRegister();
    expect(screen.getByText('Create your AREA account')).toBeTruthy();
    expect(
      screen.getByRole('tab', { name: 'Create account' }).props
        .accessibilityState,
    ).toMatchObject({
      selected: true,
    });
    expect(screen.getByText('At least 12 characters.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Sign in' }));
    expect(screen.getByText('Sign in to AREA')).toBeTruthy();
  });

  it('registers and hands the address to the next screen, with no session', async () => {
    fetchMock.mockResolvedValueOnce(
      json(201, { id: '3f2a', email: 'jo@example.com' }),
    );
    await openRegister();
    await fill('Email', ' jo@example.com ');
    await fill('Password', 'correct horse battery');
    await press('Create account');
    await screen.findByRole('button', { name: 'Create account' });
    await jest.requireActual('react').act(async () => {});
    expect(sent(fetchMock.mock.calls[0])).toMatchObject({
      url: 'http://api.test/api/auth/register',
      body: { email: 'jo@example.com', password: 'correct horse battery' },
    });
    expect(onRegistered).toHaveBeenCalledWith('jo@example.com');
    expect(getSession().status).toBe('signed-out');
  });

  it('refuses a short password and an invalid email before calling the server', async () => {
    await openRegister();
    await fill('Email', 'jo@');
    await fill('Password', 'short');
    await press('Create account');
    expect(
      await screen.findByText('This email address is not valid.'),
    ).toBeTruthy();
    expect(screen.getByText('Use at least 12 characters.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows a taken address under the email field', async () => {
    fetchMock.mockResolvedValueOnce(problem(409, 'email-taken'));
    await openRegister();
    await fill('Email', 'jo@example.com');
    await fill('Password', 'correct horse battery');
    await press('Create account');
    expect(
      await screen.findByText(
        'An account already exists with this email address.',
      ),
    ).toBeTruthy();
    expect(onRegistered).not.toHaveBeenCalled();
  });

  it('shows a server problem that names no field above the button', async () => {
    fetchMock.mockResolvedValueOnce(problem(429, 'rate-limited'));
    await openRegister();
    await fill('Email', 'jo@example.com');
    await fill('Password', 'correct horse battery');
    await press('Create account');
    expect(
      await screen.findByText(
        'Too many attempts. Wait a minute and try again.',
      ),
    ).toBeTruthy();
  });
});
