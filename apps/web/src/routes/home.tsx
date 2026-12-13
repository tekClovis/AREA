import { Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';

// Placeholder until the workflow list (#70); it only proves the session works.
export function Home() {
  const { t } = useTranslation();
  return <Title order={1}>{t('app.name')}</Title>;
}
