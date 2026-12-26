import { useUnsavedChanges } from '@app/client';
import { useEffect } from 'react';
import { useTelegram } from '../telegram/use-telegram';

/** Asks before unsaved changes are lost, also when the Mini App is swiped away. */
export function useUnsaved(changed: boolean, onDiscard: () => void): void {
  const telegram = useTelegram();
  useUnsavedChanges(changed, onDiscard);
  useEffect(() => {
    if (!changed) return;
    telegram?.confirmClosing(true);
    return () => telegram?.confirmClosing(false);
  }, [changed, telegram]);
}
