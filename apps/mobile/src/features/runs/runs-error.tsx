import { useTranslation } from 'react-i18next';
import { Button } from '../../components/button.tsx';
import { FormError } from '../auth/form-error.tsx';
import { isGone } from './runs.ts';

// Why the runs or one run could not be shown: gone (the header's back arrow leads out), or
// a failure worth retrying.
export function RunsError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  if (isGone(error)) return <FormError>{t('runs.notFound')}</FormError>;
  return (
    <>
      <FormError>{t('runs.loadError')}</FormError>
      <Button variant="soft" label={t('runs.retry')} onPress={onRetry} />
    </>
  );
}
