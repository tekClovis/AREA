import { Box, Button, Tabs } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { signOut } from '../features/auth/actions.ts';
import { PageHeader } from './page-header.tsx';

// The signed-in pages' tabs: one entry per top-level route.
const TABS = [
  { path: '/', label: 'nav.workflows' },
  { path: '/services', label: 'nav.services' },
] as const;

// Every signed-in page, as in the web mocks: header with tabs and logout, then the page.
export function AppShell() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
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
  const logout = (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        signOut().catch((err: unknown) => {
          console.error('Logout failed', err);
        });
      }}
    >
      {t('auth.logout')}
    </Button>
  );
  return (
    <>
      <PageHeader center={tabs} actions={logout} />
      <Box component="main" maw={1120} mx="auto" px="lg" pb="xl">
        <Outlet />
      </Box>
    </>
  );
}
