import { useRegister } from '@area/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, PasswordInput, Stack, TextInput } from '@mantine/core';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { applyProblem, FormError } from './form-error.tsx';
import { registerSchema, type RegisterValues } from './schemas.ts';

export function RegisterForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const register_ = useRegister();
  const [rootError, setRootError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setRootError(null);
    try {
      const { data } = await register_.mutateAsync({ data: values });
      // No session yet: the account must be confirmed from the mail first.
      void navigate('/confirm', { state: { email: data.email } });
    } catch (err) {
      applyProblem<RegisterValues>(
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
          description={t('auth.fields.passwordHint')}
          autoComplete="new-password"
          error={errors.password?.message && t(errors.password.message)}
        />
        {rootError !== null && <FormError>{t(rootError)}</FormError>}
        <Button type="submit" mt={6} fullWidth loading={register_.isPending}>
          {t('auth.register.submit')}
        </Button>
      </Stack>
    </form>
  );
}
