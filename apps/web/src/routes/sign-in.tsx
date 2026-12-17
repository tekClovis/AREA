import { oauthErrorMessageKey } from '@area/shared';
import { Alert, Box, SegmentedControl, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { PageHeader } from '../components/page-header.tsx';
import { useErrorParam } from '../components/use-error-param.ts';
import { ExampleWorkflow } from '../features/auth/example-workflow.tsx';
import { FormError } from '../features/auth/form-error.tsx';
import { GoogleButton } from '../features/auth/google-button.tsx';
import { LoginForm } from '../features/auth/login-form.tsx';
import { RegisterForm } from '../features/auth/register-form.tsx';
import { confirmedFromState } from '../features/auth/route-state.ts';

type Mode = 'sign-in' | 'register';

// One screen, two tabs (mock "sign-in"): /sign-in and /register.
export function SignIn({ mode }: { mode: Mode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { state } = useLocation();
  const key = mode === 'sign-in' ? 'signIn' : 'register';
  // A failed Google login lands on /sign-in?error=<key> (api.md §3).
  const [googleError, setGoogleError] = useErrorParam(oauthErrorMessageKey);

  return (
    <>
      <PageHeader />
      <Box
        component="main"
        maw={1120}
        mx="auto"
        px="lg"
        pt="md"
        pb={48}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 40,
          alignItems: 'flex-start',
        }}
      >
        <Box style={{ flex: '1 1 340px', maxWidth: 440, minWidth: 0 }}>
          <Title order={1} mt={8} style={{ letterSpacing: '-0.035em' }}>
            {t(`auth.${key}.title`)}
          </Title>
          <Text c="dimmed" mt={10} lh={1.5}>
            {t(`auth.${key}.subtitle`)}
          </Text>
          {mode === 'sign-in' && confirmedFromState(state) && (
            <Alert
              role="status"
              variant="outline"
              color="var(--area-ink)"
              mt="md"
            >
              {t('auth.signIn.confirmed')}
            </Alert>
          )}
          <SegmentedControl
            mt={24}
            fullWidth
            aria-label={t('auth.tabs.label')}
            value={mode}
            data={[
              { value: 'sign-in', label: t('auth.tabs.signIn') },
              { value: 'register', label: t('auth.tabs.register') },
            ]}
            onChange={(value) => void navigate(`/${value}`)}
          />
          {googleError !== null && (
            <FormError
              mt={20}
              withCloseButton
              closeButtonLabel={t('auth.google.dismiss')}
              onClose={() => setGoogleError(null)}
            >
              {t(googleError)}
            </FormError>
          )}
          <Box mt={20}>
            <GoogleButton />
            {mode === 'sign-in' ? <LoginForm /> : <RegisterForm />}
          </Box>
        </Box>
        <Box style={{ flex: '1 1 340px', minWidth: 0 }}>
          <ExampleWorkflow />
        </Box>
      </Box>
    </>
  );
}
