import { QueryBoundary, useApiMutation, useApiQuery, useI18n } from '@app/client';
import { authApi, type IdentityProvider } from '@app/contracts';
import { Button } from '@app/ui';

export const providerNames: Record<IdentityProvider, string> = { google: 'Google', telegram: 'Telegram' };

/** Sign-in with the providers this installation has switched on. */
export function ProviderButtons({ returnTo }: { returnTo: string | undefined }) {
  const { t } = useI18n();
  const options = useApiQuery(authApi.options, {});
  const start = useApiMutation(authApi.startProvider, {
    onSuccess: ({ authorizationUrl }) => location.assign(authorizationUrl),
  });
  return (
    <QueryBoundary query={options} loading={null}>
      {({ providers }) =>
        providers.length > 0 && (
          <div className="grid gap-2">
            <p className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
              {t('auth.or')}
            </p>
            {providers.map((provider) => (
              <Button
                key={provider}
                variant="secondary"
                pending={start.isPending && start.variables.params.provider === provider}
                onClick={() => start.mutate({ params: { provider }, body: { returnTo } })}
              >
                {t('auth.continueWith', { provider: providerNames[provider] })}
              </Button>
            ))}
          </div>
        )
      }
    </QueryBoundary>
  );
}

/** The API sends the browser back with `?error=<problem code>` when a provider sign-in or connection failed. */
export function useProviderErrorMessage(): (code: string) => string {
  const { t, translator } = useI18n();
  return (code) => {
    const key = `errors.${code}`;
    const text = translator(key);
    return text === key ? t('errors.sign_in_failed') : text;
  };
}
