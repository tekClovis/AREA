import { setHeaders } from '@area/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { loadServerAddress } from '../src/features/settings/server-address.ts';
import { initI18n } from '../src/i18n.ts';
import { queryClient } from '../src/query-client.ts';

// Mobile sends no X-Area-Client: its absence is what makes the mobile channel (api.md §3).
// #77 adds Authorization here.
setHeaders(() => ({}));
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [ready, setReady] = useState(false);

  // Both fall back to defaults on their own, so this never leaves the splash up.
  useEffect(() => {
    Promise.all([loadServerAddress(), initI18n()]).finally(() => {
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
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('app.name') }} />
      <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
      <Stack.Screen
        name="+not-found"
        options={{ title: t('notFound.title') }}
      />
    </Stack>
  );
}
