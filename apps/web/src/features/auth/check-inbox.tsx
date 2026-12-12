import { useResendConfirmation } from '@area/shared';
import { Anchor, Button, Group, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { FormError } from './form-error.tsx';
import { toFormProblem } from './problem.ts';

// "We sent a link to <email>": the page after registering, with a way to send it again.
export function CheckInbox({ email }: { email: string }) {
  const { t } = useTranslation();
  const resend = useResendConfirmation();
  const [resent, setResent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onResend = async () => {
    setResent(false);
    setError(null);
    try {
      await resend.mutateAsync({ data: { email } });
      setResent(true);
    } catch (err) {
      setError(toFormProblem(err, []).root ?? 'errors.internal');
    }
  };

  return (
    <Stack gap={0}>
      <Text c="dimmed" lh={1.55} mt={12}>
        <Trans
          i18nKey="auth.confirmEmail.body"
          values={{ email }}
          components={{
            strong: (
              <strong style={{ fontWeight: 600, color: 'var(--area-ink)' }} />
            ),
          }}
        />
      </Text>
      {resent && (
        <Text role="status" mt="md">
          {t('auth.confirmEmail.resent')}
        </Text>
      )}
      {error !== null && <FormError mt="md">{t(error)}</FormError>}
      <Group mt={28} gap="sm" grow preventGrowOverflow={false}>
        <Button
          variant="outline"
          loading={resend.isPending}
          onClick={() => void onResend()}
        >
          {t('auth.confirmEmail.resend')}
        </Button>
        <Button component={Link} to="/sign-in">
          {t('auth.confirmEmail.goToSignIn')}
        </Button>
      </Group>
      <Text c="dimmed" fz="sm" lh={1.55} mt={28}>
        <Trans
          i18nKey="auth.confirmEmail.noEmail"
          components={{
            link: (
              <Anchor
                component={Link}
                to="/register"
                fw={500}
                c="var(--area-ink)"
              />
            ),
          }}
        />
      </Text>
    </Stack>
  );
}
