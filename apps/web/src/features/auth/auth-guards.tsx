import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useSession } from './use-session.ts';

// The session is `loading` until the refresh at page load answers: render nothing meanwhile,
// so a signed-in user does not flash the sign-in page.
export function RequireSession({ children }: { children: ReactNode }) {
  const { status } = useSession();
  if (status === 'loading') return null;
  return status === 'signed-in' ? children : <Navigate to="/sign-in" replace />;
}

export function GuestOnly({ children }: { children: ReactNode }) {
  const { status } = useSession();
  if (status === 'loading') return null;
  return status === 'signed-out' ? children : <Navigate to="/" replace />;
}
