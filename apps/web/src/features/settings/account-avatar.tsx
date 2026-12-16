import { Avatar } from '@mantine/core';
import { avatarLetter } from './settings.ts';

// An ink disc with the email's first letter, as in the mocks' header and Account card.
export function AccountAvatar({
  email,
  size,
}: {
  email?: string;
  size: number;
}) {
  return (
    <Avatar
      size={size}
      radius="xl"
      aria-hidden
      styles={{
        placeholder: {
          backgroundColor: 'var(--area-ink)',
          color: 'var(--area-canvas)',
          fontWeight: 600,
        },
      }}
    >
      {email === undefined ? null : avatarLetter(email)}
    </Avatar>
  );
}
