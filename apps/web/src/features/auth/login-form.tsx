import { useLogin } from '@area/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, PasswordInput, Stack, TextInput } from '@mantine/core';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { startSession } from './actions.ts';
import { applyProblem, FormError } from './form-error.tsx';
import { loginSchema, type LoginValues } from './schemas.ts';

export function LoginForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const login = useLogin();
  const [rootError, setRootError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setRootError(null);
    try {
      const { data } = await login.mutateAsync({ data: values });
      startSession(data.accessToken);
      void navigate('/', { replace: true });
    } catch (err) {
      applyProblem<LoginValues>(
        err,
        ['email', 'password'],
        setError,
        setRootError,
      );
    }
  });

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate>
      <Stack gap="sm">
        <TextInput
          {...register('email')}
          type="email"
          label={t('auth.fields.email')}
          autoComplete="email"
          error={errors.email?.message && t(errors.email.message)}
        />
        <PasswordInput
          {...register('password')}
          label={t('auth.fields.password')}
          autoComplete="current-password"
          error={errors.password?.message && t(errors.password.message)}
        />
        {rootError !== null && <FormError>{t(rootError)}</FormError>}
        <Button type="submit" mt={6} fullWidth loading={login.isPending}>
          {t('auth.signIn.submit')}
        </Button>
      </Stack>
    </form>
  );
}
