import { createBrowserRouter } from 'react-router';
import { GuestOnly, RequireSession } from '../features/auth/auth-guards.tsx';
import { Confirm } from './confirm.tsx';
import { Home } from './home.tsx';
import { NotFound } from './not-found.tsx';
import { SignIn } from './sign-in.tsx';

export const router = createBrowserRouter([
  {
    path: '/',
    element: (
      <RequireSession>
        <Home />
      </RequireSession>
    ),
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
