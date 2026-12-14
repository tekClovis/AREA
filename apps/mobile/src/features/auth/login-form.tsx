import { useLogin } from '@area/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../components/button.tsx';
import { TextField } from '../../components/text-field.tsx';
import { applyProblem, FormError } from './form-error.tsx';
import { loginSchema, type LoginValues } from './schemas.ts';
import { startSession } from './session.ts';

// On success the session store flips and the route guards in app/_layout.tsx move the app
// to the signed-in screens: nothing to navigate to here.
export function LoginForm() {
  const { t } = useTranslation();
  const login = useLogin();
  const [rootError, setRootError] = useState<string | null>(null);
  const {
    control,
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
      await startSession(data);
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
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            error={errors.password?.message && t(errors.password.message)}
          />
        )}
      />
      {rootError !== null && <FormError>{t(rootError)}</FormError>}
      <Button
        label={t('auth.signIn.submit')}
        busy={login.isPending}
        onPress={() => void onSubmit()}
      />
    </View>
  );
}

const styles = StyleSheet.create({ form: { gap: 14 } });
