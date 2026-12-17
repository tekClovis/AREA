import { createBrowserRouter } from 'react-router';
import { AppShell } from '../components/app-shell.tsx';
import { GuestOnly, RequireSession } from '../features/auth/auth-guards.tsx';
import { BuilderPage } from '../features/builder/builder-page.tsx';
import { RunsPage } from '../features/runs/runs-page.tsx';
import { ServicesPage } from '../features/services/services-page.tsx';
import { SettingsPage } from '../features/settings/settings-page.tsx';
import { WorkflowsPage } from '../features/workflows/workflows-page.tsx';
import { Confirm } from './confirm.tsx';
import { NotFound } from './not-found.tsx';
import { SignIn } from './sign-in.tsx';

export const router = createBrowserRouter([
  // Every signed-in page shares the session guard and the header.
  {
    element: (
      <RequireSession>
        <AppShell />
      </RequireSession>
    ),
    children: [
      { path: '/', element: <WorkflowsPage /> },
      { path: '/workflows/new', element: <BuilderPage /> },
      { path: '/workflows/:id/runs', element: <RunsPage /> },
      { path: '/workflows/:id', element: <BuilderPage /> },
      { path: '/services', element: <ServicesPage /> },
      { path: '/settings', element: <SettingsPage /> },
    ],
  },
  {
    path: '/sign-in',
    element: (
      <GuestOnly>
        <SignIn mode="sign-in" />
      </GuestOnly>
    ),
  },
  {
    path: '/register',
    element: (
      <GuestOnly>
        <SignIn mode="register" />
      </GuestOnly>
    ),
  },
  // Open to everyone: the mail link may be opened while signed in elsewhere.
  { path: '/confirm', element: <Confirm /> },
  { path: '*', element: <NotFound /> },
]);
