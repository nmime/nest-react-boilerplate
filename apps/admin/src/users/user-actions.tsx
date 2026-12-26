import { useI18n, useSession } from '@app/client';
import {
  auditApi,
  coversRoles,
  meApi,
  type Permission,
  type Role,
  roles,
  type UserDetail,
  usersApi,
} from '@app/contracts';
import { Button, Checkbox, Field, FieldGroup } from '@app/ui';
import { useId, useState } from 'react';
import { ActionDialog } from '../shared/action-dialog';

// The own account is among them: an administrator may change it here as well.
const invalidates = [usersApi.get, usersApi.list, usersApi.stats, auditApi.list, meApi.get];

const simpleActions = {
  block: { endpoint: usersApi.block, destructive: true },
  unblock: { endpoint: usersApi.unblock, destructive: false },
  revokeSessions: { endpoint: usersApi.revokeSessions, destructive: true },
};
type Action = keyof typeof simpleActions | 'setRoles';

export function UserActions({ user }: { user: UserDetail }) {
  const { t } = useI18n();
  const { can, user: actor } = useSession();
  const [open, setOpen] = useState<Action | null>(null);
  const explanationId = useId();
  const held = new Set(actor?.permissions);
  const covered = coversRoles(held, user.roles);

  const available: { action: Action; permission: Permission }[] = [
    { action: 'setRoles', permission: 'users:roles' },
    { action: 'revokeSessions', permission: 'users:write' },
    { action: user.status === 'blocked' ? 'unblock' : 'block', permission: 'users:write' },
  ];
  const shown = available.filter(({ permission }) => can(permission));
  if (shown.length === 0) return null;

  const refusalOf = (action: Action) => {
    if (!covered) return t('user.notCovered');
    return action === 'block' && user.id === actor?.id ? t('user.ownBlock') : undefined;
  };
  const explanation = shown.map(({ action }) => refusalOf(action)).find(Boolean);
  const close = () => setOpen(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {shown.map(({ action }) => (
        <Button
          key={action === 'unblock' ? 'block' : action}
          variant="secondary"
          aria-disabled={refusalOf(action) !== undefined}
          aria-describedby={refusalOf(action) && explanationId}
          onClick={() => setOpen(action)}
        >
          {t(`user.${action}`)}
        </Button>
      ))}
      {explanation && (
        <p id={explanationId} className="text-muted-foreground">
          {explanation}
        </p>
      )}
      {open === 'setRoles' && <RolesDialog user={user} held={held} onClose={close} />}
      {open && open !== 'setRoles' && (
        <ActionDialog
          {...simpleActions[open]}
          request={(reason) => ({ params: { id: user.id }, body: { reason } })}
          invalidates={invalidates}
          asksReason
          title={t(`user.${open}.title`, { name: user.displayName })}
          description={t(`user.${open}.text`)}
          confirmLabel={t(`user.${open}`)}
          done={t(`user.${open}.done`)}
          onClose={close}
        />
      )}
    </div>
  );
}

interface RolesDialogProps {
  user: UserDetail;
  held: ReadonlySet<Permission>;
  onClose: () => void;
}

/** Offers only the roles the administrator may hand out; the API checks the same rule. */
function RolesDialog({ user, held, onClose }: RolesDialogProps) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<readonly Role[]>(user.roles);
  const unchanged = roles.every((role) => selected.includes(role) === user.roles.includes(role));
  return (
    <ActionDialog
      endpoint={usersApi.setRoles}
      request={(reason) => ({ params: { id: user.id }, body: { roles: [...selected], reason } })}
      invalidates={invalidates}
      asksReason
      invalid={selected.length === 0 || unchanged}
      title={t('user.setRoles.title', { name: user.displayName })}
      description={t('user.setRoles.text')}
      confirmLabel={t('user.setRoles.confirm')}
      done={t('user.setRoles.done')}
      onClose={onClose}
    >
      <FieldGroup label={t('users.roles')} error={selected.length === 0 && t('user.setRoles.none')}>
        {roles.map((role) => {
          const grantable = coversRoles(held, [role]);
          return (
            <Field
              key={role}
              layout="inline"
              label={t(`role.${role}`)}
              hint={t(grantable ? `role.${role}.hint` : 'user.setRoles.tooStrong')}
            >
              <Checkbox
                checked={selected.includes(role)}
                disabled={!grantable}
                onCheckedChange={(checked) =>
                  setSelected(checked ? [...selected, role] : selected.filter((other) => other !== role))
                }
              />
            </Field>
          );
        })}
      </FieldGroup>
    </ActionDialog>
  );
}
