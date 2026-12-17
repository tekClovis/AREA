import { getGoogleLoginUrl, googleIcon, useGetMe } from '@area/shared';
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
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../components/icon.tsx';
import { LanguageSelect } from '../../components/language-select.tsx';
import { signOut } from '../auth/actions.ts';
import { FormError } from '../auth/form-error.tsx';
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
  const me = useGetMe(ME_QUERY);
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
  const { email, emailConfirmed, googleLinked } = me.data.data;
  return (
    <>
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
              {t('settings.account.linkGoogleHint', { email })}
            </Text>
          )}
        </div>
        {/* The Google login links an account whose verified email matches (api.md §3);
            any other Google account signs in as that account instead. */}
        {!googleLinked && (
          <Button
            component="a"
            href={getGoogleLoginUrl({ client: 'web' })}
            size="sm"
            variant="outline"
            leftSection={<Icon icon={googleIcon} height={16} />}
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
