import { setHeaders, setUnauthorizedHandler } from '@area/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  clientHeaders,
  refreshOnUnauthorized,
  restoreSession,
} from '../src/features/auth/session.ts';
import { useSession } from '../src/features/auth/use-session.ts';
import { loadColorScheme } from '../src/features/settings/color-scheme.ts';
import { loadServerAddress } from '../src/features/settings/server-address.ts';
import { initI18n } from '../src/i18n.ts';
import { queryClient } from '../src/query-client.ts';

// Authorization comes from the session. Mobile sends no X-Area-Client: its absence is what
// makes the mobile channel (api.md §3). A 401 `unauthorized` refreshes the session once.
setHeaders(clientHeaders);
setUnauthorizedHandler(refreshOnUnauthorized);
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [ready, setReady] = useState(false);

  // None of these rejects, and none leaves the splash up for long: the session is restored
  // after the server address is known, and gives up when the server does not answer.
  useEffect(() => {
    Promise.all([
      loadServerAddress().then(restoreSession),
      initI18n(),
      loadColorScheme(),
    ]).finally(() => {
      setReady(true);
      SplashScreen.hideAsync();
    });
  }, []);

  if (!ready) return null;
  return (
    <QueryClientProvider client={queryClient}>
      <Screens />
    </QueryClientProvider>
  );
}

// Separate component: useTranslation needs i18n initialised, which only holds once ready.
function Screens() {
  const { t } = useTranslation();
  const { status } = useSession();
  return (
    <Stack>
      <Stack.Protected guard={status === 'signed-in'}>
        <Stack.Screen
          name="index"
          options={{ title: t('workflows.title'), headerShown: false }}
        />
        <Stack.Screen
          name="workflows/[id]"
          options={{ title: t('runs.title') }}
        />
        {/* The run's status is not known before it loads: same title as its list. */}
        <Stack.Screen
          name="workflows/[id]/runs/[runId]"
          options={{ title: t('runs.title') }}
        />
      </Stack.Protected>
      <Stack.Protected guard={status === 'signed-out'}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        <Stack.Screen name="confirm-email" options={{ headerShown: false }} />
      </Stack.Protected>
      {/* Reachable signed out too: the server address is needed to sign in. */}
      <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
      <Stack.Screen
        name="+not-found"
        options={{ title: t('notFound.title') }}
      />
    </Stack>
  );
}
