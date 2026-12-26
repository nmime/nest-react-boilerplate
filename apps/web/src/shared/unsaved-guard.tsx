import { useI18n } from '@app/client';
import { ConfirmDialog } from '@app/ui';
import { useBlocker } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTelegram } from '../telegram/use-telegram';

/** Asks before unsaved changes are lost: inside the app, when the tab closes and when the Mini App is swiped away. */
export function UnsavedGuard({ dirty }: { dirty: boolean }) {
  const { t } = useI18n();
  const telegram = useTelegram();
  const blocker = useBlocker({ shouldBlockFn: () => dirty, enableBeforeUnload: () => dirty, withResolver: true });

  useEffect(() => {
    if (!dirty) return;
    telegram?.confirmClosing(true);
    return () => telegram?.confirmClosing(false);
  }, [dirty, telegram]);

  return (
    <ConfirmDialog
      open={blocker.status === 'blocked'}
      onOpenChange={() => blocker.reset?.()}
      onConfirm={() => blocker.proceed?.()}
      title={t('unsaved.title')}
      description={t('unsaved.description')}
      confirmLabel={t('unsaved.leave')}
      cancelLabel={t('unsaved.stay')}
      destructive
    />
  );
}
