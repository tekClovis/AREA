import { getGoogleLoginUrl, googleIcon } from '@area/shared';
import { Button, Divider } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../components/icon.tsx';

// "Continue with Google", then the divider before the email form (mock "sign-in").
// A plain link: the server answers with a redirect to Google, then back to the app with
// the refresh cookie set (api.md §3), and main.tsx refreshes the session on load.
export function GoogleButton() {
  const { t } = useTranslation();
  return (
    <>
      <Button
        component="a"
        href={getGoogleLoginUrl({ client: 'web' })}
        variant="outline"
        fullWidth
        leftSection={<Icon icon={googleIcon} height={18} />}
      >
        {t('auth.google.continue')}
      </Button>
      <Divider
        my={20}
        label={t('auth.google.or')}
        labelPosition="center"
        styles={{ label: { fontSize: 14, color: 'var(--area-muted)' } }}
      />
    </>
  );
}
