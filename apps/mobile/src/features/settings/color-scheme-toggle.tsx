import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '../../components/segmented-control.tsx';
import {
  changeColorScheme,
  getColorSchemeChoice,
  subscribeColorSchemeChoice,
  type ColorScheme,
} from './color-scheme.ts';

// Light | Dark | System, in the Settings screen. Shows the saved choice, so System stays
// selected whatever the device shows.
export function ColorSchemeToggle() {
  const { t } = useTranslation();
  const scheme = useSyncExternalStore(
    subscribeColorSchemeChoice,
    getColorSchemeChoice,
  );
  return (
    <SegmentedControl<ColorScheme>
      label={t('colorScheme.label')}
      value={scheme}
      options={[
        { value: 'light', label: t('colorScheme.light') },
        { value: 'dark', label: t('colorScheme.dark') },
        { value: 'auto', label: t('colorScheme.auto') },
      ]}
      onChange={(next) => {
        void changeColorScheme(next);
      }}
    />
  );
}
