import { useLocalSearchParams, useRouter } from 'expo-router';
import { AuthScreen } from '../src/features/auth/auth-screen.tsx';

// /sign-in and /sign-in?mode=register: the tabs of one screen, as on the web app.
export default function SignInRoute() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const router = useRouter();
  return (
    <AuthScreen
      mode={mode === 'register' ? 'register' : 'sign-in'}
      onModeChange={(next) => router.setParams({ mode: next })}
      onRegistered={(email) =>
        router.replace({ pathname: '/confirm-email', params: { email } })
      }
      onOpenSettings={() => router.push('/settings')}
    />
  );
}
