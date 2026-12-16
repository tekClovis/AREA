import { Box, Group } from '@mantine/core';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LanguageSelect } from './language-select.tsx';
import { Logo } from './logo.tsx';

// Logo and language selector, as at the top of the web mocks. Signed-in pages add their
// tabs (`center`) and put the avatar in place of the selector (`actions`): language moves
// to the settings page there.
export function PageHeader({
  center,
  actions = <LanguageSelect />,
}: {
  center?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Group maw={1120} mx="auto" px="lg" py="md" justify="space-between">
      <Box component={Link} to="/" c="inherit" td="none">
        <Group gap="xs">
          <Logo />
          <Box component="span" fw={600} fz={19} aria-hidden="true">
            AREA
          </Box>
        </Group>
      </Box>
      {center}
      <Group gap="sm">{actions}</Group>
    </Group>
  );
}
