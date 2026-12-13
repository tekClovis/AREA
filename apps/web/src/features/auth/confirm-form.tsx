import { useConfirm } from '@area/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, PasswordInput, Stack } from '@mantine/core';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { applyProblem, FormError } from './form-error.tsx';
import { problemType } from './problem.ts';
import { confirmSchema, type ConfirmValues } from './schemas.ts';
import { getSession } from './session.ts';

// The page behind the mail link: confirming needs the token and the account password.
export function ConfirmForm({ token }: { token: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [rootError, setRootError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ConfirmValues>({
    resolver: zodResolver(confirmSchema),
    defaultValues: { password: '' },
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    setRootError(null);
    try {
      await confirm.mutateAsync({ data: { token, password } });
      // Opened while signed in: /sign-in would bounce to home anyway (GuestOnly).
      if (getSession().status === 'signed-in') {
        void navigate('/', { replace: true });
      } else {
        void navigate('/sign-in', {
          replace: true,
          state: { confirmed: true },
        });
      }
    } catch (err) {
      // 401 invalid-credentials here means a wrong password, the link is kept.
      if (problemType(err) === '/errors/invalid-credentials') {
        setError('password', {
          type: 'server',
          message: 'auth.confirm.wrongPassword',
        });
        return;
      }
      applyProblem<ConfirmValues>(err, ['password'], setError, setRootError);
    }
  });

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate>
      <Stack gap="sm" mt={28}>
        <PasswordInput
          {...register('password')}
          label={t('auth.fields.password')}
          autoComplete="current-password"
          error={errors.password?.message && t(errors.password.message)}
        />
        {rootError !== null && <FormError>{t(rootError)}</FormError>}
        <Button type="submit" mt={6} fullWidth loading={confirm.isPending}>
          {t('auth.confirm.submit')}
        </Button>
      </Stack>
    </form>
  );
}
