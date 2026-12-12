import { Button, Stack, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { signOut } from '../features/auth/actions.ts';

// Placeholder until the workflow list (#70); it only proves the session works.
export function Home() {
  const { t } = useTranslation();
  return (
    <Stack p="xl" maw={480}>
      <Title order={1}>{t('app.name')}</Title>
      <Button
        variant="outline"
        onClick={() => {
          signOut().catch((err: unknown) => {
            console.error('Logout failed', err);
          });
        }}
      >
        {t('auth.logout')}
      </Button>
    </Stack>
  );
}
