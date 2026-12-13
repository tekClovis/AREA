import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/button.tsx';
import { signOut } from './session.ts';

// Ends the session. The route guards then send the app back to the sign-in screen.
export function LogoutButton() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  async function onPress(): Promise<void> {
    setBusy(true);
    // signOut ends the local session whatever the server answers, and then this screen
    // goes away; nothing to put back.
    await signOut();
  }

  return (
    <Button
      variant="soft"
      label={t('auth.logout')}
      busy={busy}
      onPress={() => void onPress()}
    />
  );
}
