import { QueryBoundary, useApiMutation, useApiQuery, useErrorMessage, useFormatters, useI18n } from '@app/client';
import { authApi, type Connection, type IdentityProvider, identityProviders, meApi } from '@app/contracts';
import { Button, buttonVariants, Card, CardHeader, ConfirmDialog, EmptyState, toast } from '@app/ui';
import { Link2Off } from 'lucide-react';
import { useState } from 'react';
import { providerNames, useProviderErrorMessage } from '../auth/providers';
import { Alert } from '../shared/forms';
import { useTelegram } from '../telegram/use-telegram';

/** Leaves for the provider, which sends the browser back here. */
function ConnectProvider({ provider }: { provider: IdentityProvider }) {
  const { t } = useI18n();
  const start = useApiMutation(meApi.startConnection, {
    onSuccess: ({ authorizationUrl }) => location.assign(authorizationUrl),
  });
  return (
    <Button
      variant="secondary"
      size="sm"
      pending={start.isPending}
      onClick={() => start.mutate({ params: { provider }, body: { returnTo: '/settings?tab=connections' } })}
    >
      {t('settings.connections.connect')}
    </Button>
  );
}

/** Two steps, because a browser opens another app only from a click, not from the answer to a request. */
function ConnectTelegramBot() {
  const { t } = useI18n();
  const link = useApiMutation(meApi.createTelegramLink);
  if (link.data) {
    return (
      <a
        href={link.data.url}
        target="_blank"
        rel="noreferrer"
        className={buttonVariants({ size: 'sm' })}
        // The link works once.
        onClick={() => link.reset()}
      >
        {t('settings.connections.openTelegram')}
      </a>
    );
  }
  return (
    <Button variant="secondary" size="sm" pending={link.isPending} onClick={() => link.mutate()}>
      {t('settings.connections.connect')}
    </Button>
  );
}

function Disconnect({ provider }: { provider: IdentityProvider }) {
  const { t } = useI18n();
  const describe = useErrorMessage();
  const [open, setOpen] = useState(false);
  const remove = useApiMutation(meApi.removeConnection, {
    invalidates: [meApi.connections],
    silentError: true,
    onSuccess: () => {
      setOpen(false);
      toast.success(t('settings.connections.removed'));
    },
  });
  const name = providerNames[provider];
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => {
          remove.reset();
          setOpen(true);
        }}
      >
        {t('settings.connections.remove')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('settings.connections.removeTitle', { provider: name })}
        description={t('settings.connections.removeDescription', { provider: name })}
        confirmLabel={t('settings.connections.remove')}
        cancelLabel={t('common.cancel')}
        destructive
        pending={remove.isPending}
        error={remove.error && describe(remove.error)}
        onConfirm={() => remove.mutate({ params: { provider } })}
      />
    </>
  );
}

interface ProviderRowProps {
  provider: IdentityProvider;
  connection: Connection | undefined;
  /** The bot also learns where to send messages, so it goes before the sign-in page of Telegram. */
  viaBot: boolean;
}

function ProviderRow({ provider, connection, viaBot }: ProviderRowProps) {
  const { t } = useI18n();
  const { date } = useFormatters();
  const telegram = useTelegram();
  // Providers refuse to sign in inside the webview of another app.
  const connect = !telegram && (viaBot ? <ConnectTelegramBot /> : <ConnectProvider provider={provider} />);
  return (
    <li className="flex items-center gap-3 border-t border-border px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{providerNames[provider]}</p>
        <p className="text-muted-foreground">
          {connection
            ? [connection.label, t('settings.connections.since', { date: date(connection.createdAt) })]
                .filter(Boolean)
                .join(' · ')
            : t(telegram ? 'settings.connections.useBrowser' : 'settings.connections.notConnected')}
        </p>
      </div>
      {connection ? <Disconnect provider={provider} /> : connect}
    </li>
  );
}

export function ConnectionSettings({ error }: { error: string | undefined }) {
  const { t } = useI18n();
  const describe = useProviderErrorMessage();
  const options = useApiQuery(authApi.options, {});
  // Somebody who linked Telegram in the bot comes back to this tab.
  const connections = useApiQuery(meApi.connections, {}, { refetchOnWindowFocus: 'always' });
  return (
    <div className="grid gap-4">
      {error && <Alert>{describe(error)}</Alert>}
      <Card>
        <CardHeader
          className="pb-4"
          title={t('settings.connections.heading')}
          description={t('settings.connections.description')}
        />
        <QueryBoundary query={options}>
          {({ providers, telegramBot }) => (
            <QueryBoundary query={connections}>
              {({ items }) => {
                const linked = (provider: IdentityProvider) => items.find((item) => item.provider === provider);
                const viaBot = (provider: IdentityProvider) => provider === 'telegram' && telegramBot !== null;
                const shown = identityProviders.filter(
                  (provider) => providers.includes(provider) || viaBot(provider) || linked(provider),
                );
                if (shown.length === 0) {
                  return <EmptyState icon={<Link2Off aria-hidden />} title={t('settings.connections.none')} />;
                }
                return (
                  <ul>
                    {shown.map((provider) => (
                      <ProviderRow
                        key={provider}
                        provider={provider}
                        connection={linked(provider)}
                        viaBot={viaBot(provider)}
                      />
                    ))}
                  </ul>
                );
              }}
            </QueryBoundary>
          )}
        </QueryBoundary>
      </Card>
    </div>
  );
}
