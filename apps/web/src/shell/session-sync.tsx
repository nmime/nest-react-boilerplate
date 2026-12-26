import { useErrorMessage, useSession } from '@app/client';
import { toast } from '@app/ui';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';

/** Reacts to the session wherever it changed: runs the route guards again and applies the language of the account. */
export function SessionSync() {
  const router = useRouter();
  const { status, user } = useSession();
  const describe = useErrorMessage();
  const account = status === 'loading' ? undefined : (user?.id ?? null);
  const locale = user?.locale;
  const seen = useRef(account);

  useEffect(() => {
    if (account === undefined || account === seen.current) return;
    // The first answer is the one the guards have already used.
    if (seen.current !== undefined) void router.invalidate();
    seen.current = account;
  }, [account, router]);

  useEffect(() => {
    const { i18n } = router.options.context;
    if (!locale || locale === i18n.locale) return;
    i18n.setLocale(locale).catch((error: unknown) => toast.error(describe(error)));
    // Only when the account changes its language, not when `describe` does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, router]);

  return null;
}
