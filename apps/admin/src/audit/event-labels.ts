import { type MessageKey, useI18n } from '@app/client';
import type { AuditEvent } from '@app/contracts';

type LabelOf<Prefix extends string> = MessageKey extends infer Key
  ? Key extends `${Prefix}.${infer Name}`
    ? Name
    : never
  : never;

/** Actions with a readable name, in the order of the filter. A new one works without an entry: its raw name shows. */
export const knownActions: readonly LabelOf<'auditAction'>[] = [
  'user.blocked',
  'user.unblocked',
  'user.roles_changed',
  'user.sessions_revoked',
  'broadcast.sent',
  'broadcast.canceled',
  'job.retried',
];
export const knownTargetTypes: readonly LabelOf<'auditTarget'>[] = ['user', 'broadcast', 'job'];

export function useEventLabels() {
  const { t, translator } = useI18n();
  const label = (prefix: string, value: string) => {
    const key = `${prefix}.${value}`;
    const text = translator(key);
    return text === key ? value : text;
  };
  return {
    action: (action: string) => label('auditAction', action),
    targetType: (type: string) => label('auditTarget', type),
    actor: ({ actor }: AuditEvent) => (actor ? (actor.displayName ?? actor.email ?? actor.id) : t('audit.system')),
  };
}
