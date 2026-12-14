import {
  getListConnectionsQueryKey,
  useDisconnect,
  useGetCatalog,
  useListConnections,
  useStartConnection,
  type Language,
} from '@area/shared';
import { Button, Loader, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { FormError } from '../auth/form-error.tsx';
import { toFormProblem } from '../auth/problem.ts';
import { ServiceCard } from './service-card.tsx';
import {
  isSafeRedirect,
  oauthErrorKey,
  toServiceCards,
  type ServiceCard as Service,
} from './services.ts';

// Connect and disconnect the accounts workflows act through (mock "services", api.md §2).
export function ServicesPage() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  // Kept in state: the connect callback's `?error=` is dropped from the URL right away.
  const [error, setError] = useState(() => oauthErrorKey(params.get('error')));
  useEffect(() => {
    if (!params.has('error')) return;
    const rest = new URLSearchParams(params);
    rest.delete('error');
    setParams(rest, { replace: true });
  }, [params, setParams]);

  const connections = useListConnections();
  // Only decorates the cards: its failure leaves them usable.
  const catalog = useGetCatalog({
    query: { staleTime: Infinity, retry: false },
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: getListConnectionsQueryKey() });

  const clear = () => setError(null);
  const fail = (err: unknown) => setError(toFormProblem(err, []).root ?? null);
  const start = useStartConnection({
    mutation: {
      onMutate: clear,
      onSuccess: ({ data }) => {
        if (isSafeRedirect(data.url)) window.location.assign(data.url);
        else setError('oauthErrors.provider-error');
      },
      onError: fail,
    },
  });
  const disconnect = useDisconnect({
    mutation: {
      onMutate: clear,
      // 404: already disconnected elsewhere, the refreshed list says so.
      onError: (err) => {
        if (err.status !== 404) fail(err);
      },
      onSettled: refresh,
    },
  });
  // At most one request runs at a time; its card shows the spinner.
  const pendingProvider = start.isPending
    ? start.variables.provider
    : disconnect.isPending
      ? disconnect.variables.provider
      : undefined;
  const confirmDisconnect = ({ provider, name }: Service) => {
    if (window.confirm(t('services.disconnectConfirm', { name })))
      disconnect.mutate({ provider });
  };
  const cards =
    connections.data &&
    toServiceCards(
      connections.data.data,
      catalog.data?.data,
      i18n.language as Language,
    );

  return (
    <Stack gap="lg" maw={880}>
      <div>
        <Title order={1}>{t('services.title')}</Title>
        <Text c="dimmed" mt={8} lh={1.5}>
          {t('services.intro')}
        </Text>
      </div>
      {error !== null && (
        <FormError
          withCloseButton
          closeButtonLabel={t('services.dismiss')}
          onClose={clear}
        >
          {t(error)}
        </FormError>
      )}
      {connections.isPending ? (
        <Loader aria-label={t('services.title')} />
      ) : connections.isError ? (
        <FormError>
          <Stack gap="xs" align="flex-start">
            {t('services.loadError')}
            <Button
              size="xs"
              variant="outline"
              onClick={() => void connections.refetch()}
            >
              {t('services.retry')}
            </Button>
          </Stack>
        </FormError>
      ) : (
        <SimpleGrid cols={{ base: 1, md: 2 }}>
          {cards?.map((card) => (
            <ServiceCard
              key={card.provider}
              card={card}
              pending={pendingProvider === card.provider}
              onConnect={() => start.mutate({ provider: card.provider })}
              onDisconnect={() => confirmDisconnect(card)}
            />
          ))}
        </SimpleGrid>
      )}
    </Stack>
  );
}
