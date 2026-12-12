import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ConfirmEmailScreen } from '../src/features/auth/confirm-email-screen.tsx';

export default function ConfirmEmailRoute() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  const router = useRouter();
  // Opened without an address (a stale link): nothing to confirm here.
  if (email === undefined || email === '') return <Redirect href="/sign-in" />;
  return (
    <ConfirmEmailScreen
      email={email}
      onGoToSignIn={() => router.replace('/sign-in')}
      onUseAnotherAddress={() =>
        router.replace({ pathname: '/sign-in', params: { mode: 'register' } })
      }
    />
  );
}
