import {
  getGetMeQueryKey,
  googleIcon,
  oauthErrorMessageKey,
  useGetMe,
  useStartGoogleLink,
  useUnlinkGoogle,
} from '@area/shared';
import {
  Button,
  Card,
  Divider,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  Title,
  useMantineColorScheme,
} from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../components/icon.tsx';
import { LanguageSelect } from '../../components/language-select.tsx';
import {
  useErrorParam,
  useOnceParam,
} from '../../components/use-error-param.ts';
import { signOut } from '../auth/actions.ts';
import { FormError } from '../auth/form-error.tsx';
import { toFormProblem } from '../auth/problem.ts';
import { isSafeRedirect } from '../services/services.ts';
import { AccountAvatar } from './account-avatar.tsx';
import { COLOR_SCHEMES, isColorScheme, ME_QUERY } from './settings.ts';

function Section({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Card withBorder radius="lg" padding="lg" component="section">
      <Group justify="space-between" gap="md">
        <div style={{ flex: '1 1 260px' }}>
          <Title order={2} size="h4">
            {title}
          </Title>
          {hint !== undefined && (
            <Text size="sm" c="dimmed" mt={4} lh={1.5}>
              {hint}
            </Text>
          )}
        </div>
        {action}
      </Group>
      {children !== undefined && (
        <Stack mt="md" gap="md">
          {children}
        </Stack>
      )}
    </Card>
  );
}

function Account() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const me = useGetMe(ME_QUERY);
  // The link callback's `?linked=google`.
  const [linked] = useOnceParam('linked', (value) => value === 'google');
  // The link callback's `?error=`, then this page's own request failures.
  const [error, setError] = useErrorParam(oauthErrorMessageKey);
  const fail = (err: unknown) => setError(toFormProblem(err, []).root ?? null);
  const startLink = useStartGoogleLink({
    mutation: {
      onMutate: () => setError(null),
      onSuccess: ({ data }) => {
        if (isSafeRedirect(data.url)) window.location.assign(data.url);
        else setError('oauthErrors.provider-error');
      },
      onError: fail,
    },
  });
  const unlink = useUnlinkGoogle({
    mutation: {
      onMutate: () => setError(null),
      onError: fail,
      onSettled: () =>
        queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() }),
    },
  });

  if (me.isPending) return <Loader aria-label={t('settings.account.title')} />;
  if (me.isError) {
    return (
      <FormError>
        <Stack gap="xs" align="flex-start">
          {t('settings.account.loadError')}
          <Button size="xs" variant="outline" onClick={() => void me.refetch()}>
            {t('settings.account.retry')}
          </Button>
        </Stack>
      </FormError>
    );
  }
  const { email, emailConfirmed, googleLinked, hasPassword } = me.data.data;
  return (
    <>
      {error !== null && (
        <FormError
          withCloseButton
          closeButtonLabel={t('services.dismiss')}
          onClose={() => setError(null)}
        >
          {t(error)}
        </FormError>
      )}
      {linked && googleLinked && (
        <Text role="status">{t('settings.account.linked')}</Text>
      )}
      <Group gap="md" wrap="nowrap">
        <AccountAvatar email={email} size={52} />
        <div style={{ minWidth: 0 }}>
          <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
            {email}
          </Text>
          <Text size="sm" c="dimmed">
            {t(
              emailConfirmed
                ? 'settings.account.emailConfirmed'
                : 'settings.account.emailNotConfirmed',
            )}
          </Text>
        </div>
      </Group>
      <Divider />
      <Group justify="space-between" gap="sm">
        <div>
          <Text size="sm" c="dimmed">
            {t('settings.account.google')}
          </Text>
          <Text>
            {t(
              googleLinked
                ? 'settings.account.googleLinked'
                : 'settings.account.googleNotLinked',
            )}
          </Text>
          {!googleLinked && (
            <Text size="sm" c="dimmed" mt={4}>
              {t('settings.account.linkGoogleHint')}
            </Text>
          )}
          {googleLinked && !hasPassword && (
            <Text size="sm" c="dimmed" mt={4}>
              {t('settings.account.unlinkNeedsPassword')}
            </Text>
          )}
        </div>
        {/* Links to this user whatever the Google email (database.md §3, link rule): the
            Google login would match on email and could sign in as another account. */}
        {googleLinked ? (
          <Button
            size="sm"
            variant="outline"
            disabled={!hasPassword}
            loading={unlink.isPending}
            onClick={() => {
              if (window.confirm(t('settings.account.unlinkConfirm')))
                unlink.mutate();
            }}
          >
            {t('settings.account.unlinkGoogle')}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            loading={startLink.isPending}
            leftSection={<Icon icon={googleIcon} height={16} />}
            onClick={() => startLink.mutate()}
          >
            {t('settings.account.linkGoogle')}
          </Button>
        )}
      </Group>
    </>
  );
}

// Account, language, theme and logout (mock "settings"); the header avatar opens it.
export function SettingsPage() {
  const { t } = useTranslation();
  const { colorScheme, setColorScheme } = useMantineColorScheme();

  return (
    <Stack gap="md" maw={680} mx="auto">
      <Title order={1}>{t('settings.title')}</Title>
      <Section title={t('settings.account.title')}>
        <Account />
      </Section>
      <Section title={t('language.label')} hint={t('settings.languageHint')}>
        {/* A list, not a segmented control: a new language needs no layout change. */}
        <LanguageSelect />
      </Section>
      <Section title={t('colorScheme.label')} hint={t('settings.themeHint')}>
        <SegmentedControl
          aria-label={t('colorScheme.label')}
          fullWidth
          data={COLOR_SCHEMES.map((value) => ({
            value,
            label: t(`colorScheme.${value}`),
          }))}
          value={colorScheme}
          onChange={(value) => {
            if (isColorScheme(value)) setColorScheme(value);
          }}
        />
      </Section>
      <Section
        title={t('auth.logout')}
        hint={t('settings.logoutHint')}
        action={
          <Button
            size="md"
            onClick={() => {
              signOut().catch((err: unknown) => {
                console.error('Logout failed', err);
              });
            }}
          >
            {t('auth.logout')}
          </Button>
        }
      />
    </Stack>
  );
}
