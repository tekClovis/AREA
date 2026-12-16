import { languageNames, type Language } from '@area/shared';
import { Select } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { changeLanguage } from '../i18n.ts';

const languages = Object.entries(languageNames).map(([value, label]) => ({
  value,
  label,
}));

// A Mantine list, not a native <select>: its dropdown can be rounded like the rest of the UI.
export function LanguageSelect() {
  const { t, i18n } = useTranslation();
  return (
    <Select
      aria-label={t('language.label')}
      data={languages}
      value={i18n.language}
      allowDeselect={false}
      size="sm"
      radius="xl"
      w="auto"
      comboboxProps={{ radius: 'lg' }}
      styles={{ input: { fontWeight: 600 } }}
      onChange={(value) => {
        if (value !== null) void changeLanguage(value as Language);
      }}
    />
  );
}
