import { useApiMutation, useErrorMessage, useI18n, type VariablesOf } from '@app/client';
import { type Endpoint, reasonSchema } from '@app/contracts';
import { ConfirmDialog, type ConfirmDialogProps, Field, Input, toast } from '@app/ui';
import { type ReactNode, useState } from 'react';

interface ActionDialogProps<E extends Endpoint> extends Pick<
  ConfirmDialogProps,
  'title' | 'description' | 'confirmLabel' | 'destructive' | 'invalid'
> {
  endpoint: E;
  /** The request to send. `reason` is empty unless `asksReason` is set. */
  request: (reason: string) => VariablesOf<E>;
  invalidates: readonly Endpoint[];
  asksReason?: boolean;
  /** Inputs of the action, above the reason. */
  children?: ReactNode;
  /** Message after success. */
  done: string;
  onDone?: () => void;
  onClose: () => void;
}

/** Confirms an action and runs it. A failure is shown inside, so that nothing typed is lost. Render it to open it. */
export function ActionDialog<E extends Endpoint>(props: ActionDialogProps<E>) {
  const { endpoint, request, invalidates, asksReason = false, invalid = false, children } = props;
  const { done, onDone, onClose, title, description, confirmLabel, destructive } = props;
  const { t } = useI18n();
  const describe = useErrorMessage();
  const [reason, setReason] = useState('');
  const action = useApiMutation(endpoint, {
    invalidates,
    silentError: true,
    onSuccess: () => {
      toast.success(done);
      onClose();
      onDone?.();
    },
  });
  return (
    <ConfirmDialog
      open
      onOpenChange={onClose}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      cancelLabel={t('common.cancel')}
      destructive={destructive}
      invalid={invalid || (asksReason && !reasonSchema.safeParse(reason).success)}
      pending={action.isPending}
      error={action.error && describe(action.error)}
      onConfirm={() => action.mutate(request(reason.trim()))}
    >
      {children}
      {asksReason && (
        <Field label={t('action.reason')} hint={t('action.reasonHint')} required>
          <Input value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
        </Field>
      )}
    </ConfirmDialog>
  );
}
