import { serviceIcon } from '@area/shared';
import { Badge, Button, Card, Group, Stack, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../components/icon.tsx';
import {
  initials,
  type ServiceCard as Service,
  type ServiceNode,
} from './services.ts';

function NodeRow({ label, nodes }: { label: string; nodes: ServiceNode[] }) {
  if (nodes.length === 0) return null;
  return (
    <Stack gap={6}>
      <Text size="xs" c="dimmed" fw={600}>
        {label}
      </Text>
      <Group gap={6}>
        {nodes.map(({ type, name }) => (
          <Badge key={type} variant="outline" color="gray" tt="none">
            {name}
          </Badge>
        ))}
      </Group>
    </Stack>
  );
}

// One provider, as in the "services" mock: status, its nodes, connect or disconnect.
export function ServiceCard({
  card,
  pending,
  onConnect,
  onDisconnect,
}: {
  card: Service;
  pending: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  const { t } = useTranslation();
  const { name, connected } = card;
  const icon = serviceIcon(card.provider);
  return (
    <Card withBorder radius="lg" padding="lg" component="section">
      <Stack gap="md">
        <Group gap="sm">
          <Badge
            size="xl"
            radius="md"
            variant="outline"
            color="gray"
            aria-hidden
          >
            {icon ? <Icon icon={icon} height={18} /> : initials(name)}
          </Badge>
          <Stack gap={2}>
            <Title order={2} size="h4">
              {name}
            </Title>
            <Text
              size="sm"
              c={connected ? undefined : 'dimmed'}
              fw={connected ? 600 : undefined}
            >
              {t(connected ? 'services.connected' : 'services.notConnected')}
            </Text>
          </Stack>
        </Group>
        <NodeRow label={t('services.triggers')} nodes={card.triggers} />
        <NodeRow label={t('services.reactions')} nodes={card.reactions} />
        <Group justify="space-between">
          <Text size="xs" c="dimmed">
            {t('services.signInWith', { name })}
          </Text>
          <Button
            size="sm"
            variant={connected ? 'outline' : 'filled'}
            loading={pending}
            onClick={connected ? onDisconnect : onConnect}
          >
            {t(connected ? 'services.disconnect' : 'services.connect')}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
