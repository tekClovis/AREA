import { useRegister } from '@area/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../components/button.tsx';
import { TextField } from '../../components/text-field.tsx';
import { applyProblem, FormError } from './form-error.tsx';
import { registerSchema, type RegisterValues } from './schemas.ts';

// No session yet: the account must be confirmed from the mail first, so the caller shows
// the "check your inbox" screen.
export function RegisterForm({
  onRegistered,
}: {
  onRegistered: (email: string) => void;
}) {
  const { t } = useTranslation();
  const register = useRegister();
  const [rootError, setRootError] = useState<string | null>(null);
  const {
    control,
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
      const { data } = await register.mutateAsync({ data: values });
      onRegistered(data.email);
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
    <View style={styles.form}>
      <Controller
        control={control}
        name="email"
        render={({ field }) => (
          <TextField
            label={t('auth.fields.email')}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            error={errors.email?.message && t(errors.email.message)}
          />
        )}
      />
      <Controller
        control={control}
        name="password"
        render={({ field }) => (
          <TextField
            label={t('auth.fields.password')}
            hint={t('auth.fields.passwordHint')}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            error={errors.password?.message && t(errors.password.message)}
          />
        )}
      />
      {rootError !== null && <FormError>{t(rootError)}</FormError>}
      <Button
        label={t('auth.register.submit')}
        busy={register.isPending}
        onPress={() => void onSubmit()}
      />
    </View>
  );
}

const styles = StyleSheet.create({ form: { gap: 14 } });
