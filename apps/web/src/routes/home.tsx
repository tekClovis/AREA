import { languageNames, type Language } from '@area/shared';
import { Select, Stack, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { changeLanguage } from '../i18n.ts';

const languages = Object.entries(languageNames).map(([value, label]) => ({
  value,
  label,
}));

// Placeholder until the first feature page.
export function Home() {
  const { t, i18n } = useTranslation();
  return (
    <Stack p="xl" maw={480}>
      <Title order={1}>{t('app.name')}</Title>
      <Select
        label={t('language.label')}
        data={languages}
        value={i18n.language}
        allowDeselect={false}
        onChange={(value) => {
          if (value !== null) void changeLanguage(value as Language);
        }}
      />
    </Stack>
  );
}
