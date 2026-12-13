import '@mantine/core/styles.css';
import './styles.css';
import { setBaseUrl, setHeaders, setUnauthorizedHandler } from '@area/shared';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { refreshOnUnauthorized } from './features/auth/actions.ts';
import { clientHeaders, refreshSession } from './features/auth/session.ts';
import { initI18n } from './i18n.ts';
import { router } from './routes/router.tsx';
import { cssVariablesResolver, theme } from './theme.ts';

// Same origin: generated paths already start with /api, nginx (or Vite) proxies them.
setBaseUrl('');
setHeaders(clientHeaders);
// Expired access token (401 unauthorized): refresh once, then the request is replayed.
setUnauthorizedHandler(refreshOnUnauthorized);
await initI18n();

// Once per page load (api.md §3). Here, not in an effect: StrictMode would send it twice
// and the second call would rotate the cookie again. A failure leaves the app signed out.
refreshSession().catch((err: unknown) => {
  console.error('Session refresh failed', err);
});

const queryClient = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider
      theme={theme}
      cssVariablesResolver={cssVariablesResolver}
      defaultColorScheme="auto"
    >
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>,
);
