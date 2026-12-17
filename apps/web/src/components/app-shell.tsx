import { useGetMe } from '@area/shared';
import { Box, Tabs } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { AccountAvatar } from '../features/settings/account-avatar.tsx';
import { ME_QUERY } from '../features/settings/settings.ts';
import { PageHeader } from './page-header.tsx';

// The signed-in pages' tabs: one entry per top-level route.
const TABS = [
  { path: '/', label: 'nav.workflows' },
  { path: '/services', label: 'nav.services' },
] as const;

// Every signed-in page, as in the web mocks: header with tabs and the avatar, then the page.
export function AppShell() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const me = useGetMe(ME_QUERY);
  const tabs = (
    <Tabs
      variant="pills"
      // The builder's pages belong to the Workflows tab.
      value={pathname.startsWith('/workflows/') ? '/' : pathname}
      onChange={(path) => {
        if (path !== null) void navigate(path);
      }}
    >
      <Tabs.List aria-label={t('nav.label')}>
        {TABS.map(({ path, label }) => (
          <Tabs.Tab key={path} value={path}>
            {t(label)}
          </Tabs.Tab>
        ))}
      </Tabs.List>
    </Tabs>
  );
  // Opens the settings page, where logout lives (mock "settings").
  const avatar = (
    <Box
      component={Link}
      to="/settings"
      aria-label={t('settings.title')}
      aria-current={pathname === '/settings' ? 'page' : undefined}
      td="none"
    >
      <AccountAvatar email={me.data?.data.email} size={40} />
    </Box>
  );
  return (
    <>
      <PageHeader center={tabs} actions={avatar} />
      <Box component="main" maw={1120} mx="auto" px="lg" pb="xl">
        <Outlet />
      </Box>
    </>
  );
}
