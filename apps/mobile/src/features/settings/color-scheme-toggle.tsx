import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'react-native';
import { SegmentedControl } from '../../components/segmented-control.tsx';
import { changeColorScheme, type ColorScheme } from './color-scheme.ts';

// Light | Dark, in the Settings screen. Reads the live scheme, so it follows the palette.
export function ColorSchemeToggle() {
  const { t } = useTranslation();
  const scheme: ColorScheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return (
    <SegmentedControl<ColorScheme>
      label={t('colorScheme.label')}
      value={scheme}
      options={[
        { value: 'light', label: t('colorScheme.light') },
        { value: 'dark', label: t('colorScheme.dark') },
      ]}
      onChange={(next) => {
        void changeColorScheme(next);
      }}
    />
  );
}
