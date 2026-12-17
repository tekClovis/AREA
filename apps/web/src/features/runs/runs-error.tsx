import { Button, Stack } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { FormError } from '../auth/form-error.tsx';

function statusOf(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

// A 400 (id not a UUID) or 404 (gone, or someone else's) will not change: no retry, so the
// page says so at once instead of spinning. Network errors and 5xx are retried as usual.
export function retryServerErrors(count: number, err: unknown): boolean {
  const status = statusOf(err);
  return (status === undefined || status >= 500) && count < 3;
}

// Why the workflow, its runs or one run could not be shown: gone (with a way back), or a
// failure worth retrying.
export function RunsError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const status = statusOf(error);
  const gone = status === 404 || status === 400;
  return (
    <FormError>
      <Stack gap="xs" align="flex-start">
        {t(gone ? 'runs.notFound' : 'runs.loadError')}
        {gone ? (
          <Button size="xs" variant="outline" component={Link} to="/">
            {t('runs.back')}
          </Button>
        ) : (
          <Button size="xs" variant="outline" onClick={onRetry}>
            {t('runs.retry')}
          </Button>
        )}
      </Stack>
    </FormError>
  );
}
