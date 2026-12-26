import { useErrorMessage, useSession, useSessionGuards } from '@app/client';
import { toast } from '@app/ui';
import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';

/** Reacts to the session wherever it changed: runs the route guards again and applies the language of the account. */
export function SessionSync() {
  const router = useRouter();
  const { user } = useSession();
  const describe = useErrorMessage();
  const locale = user?.locale;
  useSessionGuards(router);

  useEffect(() => {
    const { i18n } = router.options.context;
    if (!locale || locale === i18n.locale) return;
    i18n.setLocale(locale).catch((error: unknown) => toast.error(describe(error)));
    // Only when the account changes its language, not when `describe` does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, router]);

  return null;
}
