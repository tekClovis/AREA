import { languageNames, type Language } from '@area/shared';
import { NativeSelect } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { changeLanguage } from '../i18n.ts';

const languages = Object.entries(languageNames).map(([value, label]) => ({
  value,
  label,
}));

export function LanguageSelect() {
  const { t, i18n } = useTranslation();
  return (
    <NativeSelect
      aria-label={t('language.label')}
      data={languages}
      value={i18n.language}
      size="sm"
      radius="xl"
      w="auto"
      styles={{ input: { fontWeight: 600 } }}
      onChange={(e) => {
        void changeLanguage(e.currentTarget.value as Language);
      }}
    />
  );
}
