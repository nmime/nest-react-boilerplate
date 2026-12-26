import { ConfirmDialog } from '@app/ui';
import { useBlocker } from '@tanstack/react-router';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { LibraryKey } from '../i18n/i18n';
import { useI18n } from '../i18n/i18n-provider';

interface Form {
  /** Called when somebody agreed to lose the changes. */
  discard: () => void;
}

interface UnsavedChangesValue {
  report: (form: Form | null) => void;
  confirmLoss: (action: () => void) => void;
}

const UnsavedChangesContext = createContext<UnsavedChangesValue | null>(null);

function useUnsavedContext(): UnsavedChangesValue {
  const value = useContext(UnsavedChangesContext);
  if (!value) throw new Error('Unsaved changes need <UnsavedChanges> around the page');
  return value;
}

/** Goes around the pages and the account menu. Asks before a changed form is left, the tab closed or the session ended. */
export function UnsavedChanges({ children }: { children: ReactNode }) {
  const { translator } = useI18n();
  const t = (key: LibraryKey) => translator(key);
  const changed = useRef<Form | null>(null);
  const [active, setActive] = useState(false);
  const [asked, setAsked] = useState<{ action: () => void } | null>(null);
  const hasChanges = useCallback(() => changed.current !== null, []);
  const blocker = useBlocker({
    shouldBlockFn: hasChanges,
    enableBeforeUnload: hasChanges,
    // While there is a blocker, every navigation waits a moment, even if nothing is blocked.
    disabled: !active,
    withResolver: true,
  });
  const value = useMemo<UnsavedChangesValue>(
    () => ({
      report: (form) => {
        changed.current = form;
        setActive(form !== null);
      },
      confirmLoss: (action) => (changed.current ? setAsked({ action }) : action()),
    }),
    [],
  );

  const stay = () => {
    setAsked(null);
    blocker.reset?.();
  };
  const leave = () => {
    changed.current?.discard();
    setAsked(null);
    asked?.action();
    blocker.proceed?.();
  };
  return (
    <UnsavedChangesContext value={value}>
      {children}
      <ConfirmDialog
        open={asked !== null || blocker.status === 'blocked'}
        onOpenChange={stay}
        onConfirm={leave}
        title={t('unsaved.title')}
        description={t('unsaved.description')}
        confirmLabel={t('unsaved.leave')}
        cancelLabel={t('unsaved.stay')}
        destructive
      />
    </UnsavedChangesContext>
  );
}

/** For a form: while `changed` is true, leaving asks first. `onDiscard` runs when the changes are given up. */
export function useUnsavedChanges(changed: boolean, onDiscard?: () => void): void {
  const { report } = useUnsavedContext();
  const discard = useEffectEvent(() => onDiscard?.());
  useEffect(() => {
    if (!changed) return;
    report({ discard: () => discard() });
    return () => report(null);
  }, [changed, report]);
}

/** Wraps an action that ends the page, such as signing out: with unsaved changes it runs only after a confirmation. */
export const useConfirmLoss = () => useUnsavedContext().confirmLoss;
