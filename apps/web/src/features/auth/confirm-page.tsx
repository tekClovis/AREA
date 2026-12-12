import { Box, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router';
import { PageHeader } from '../../components/page-header.tsx';
import { CheckInbox } from './check-inbox.tsx';
import { ConfirmForm } from './confirm-form.tsx';
import { parseConfirmToken } from './confirm-token.ts';
import { emailFromState } from './route-state.ts';

function MailIcon() {
  return (
    <Box
      aria-hidden="true"
      bg="var(--area-surface)"
      style={{
        width: 64,
        height: 64,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <svg
        width="30"
        height="30"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      >
        <rect x="3" y="5" width="18" height="14" rx="2.5" />
        <path d="M4 7l8 6 8-6" />
      </svg>
    </Box>
  );
}

// `/confirm#token=…` is the link in the mail: ask for the password. `/confirm` alone is the
// "check your inbox" screen shown after registering (mock "confirm-email").
export function ConfirmPage() {
  const { t } = useTranslation();
  const { hash, state } = useLocation();
  const token = parseConfirmToken(hash);
  const email = emailFromState(state);

  // Opened by hand with neither a link nor a fresh registration: nothing to confirm here.
  if (token === null && email === null)
    return <Navigate to="/register" replace />;

  return (
    <>
      <PageHeader />
      <Box component="main" maw={480} mx="auto" px="lg" pt={40} pb={48}>
        <MailIcon />
        <Title order={1} mt={24} fz={32} style={{ letterSpacing: '-0.035em' }}>
          {t(token === null ? 'auth.confirmEmail.title' : 'auth.confirm.title')}
        </Title>
        {token !== null ? (
          <>
            <Box component="p" c="dimmed" mt={12} mb={0} lh={1.55}>
              {t('auth.confirm.body')}
            </Box>
            <ConfirmForm token={token} />
          </>
        ) : (
          <CheckInbox email={email!} />
        )}
      </Box>
    </>
  );
}
