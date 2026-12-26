import { useI18n } from '@app/client';
import { type BroadcastStatus, type JobState, type Role, roles, type UserStatus } from '@app/contracts';
import { Badge, type BadgeProps } from '@app/ui';

type Tones<State extends string> = Record<State, BadgeProps['tone']>;

const userTones: Tones<UserStatus> = { active: 'success', blocked: 'destructive' };
const jobTones: Tones<JobState> = { pending: 'neutral', running: 'primary', done: 'success', dead: 'destructive' };
const broadcastTones: Tones<BroadcastStatus> = {
  draft: 'neutral',
  sending: 'primary',
  sent: 'success',
  canceled: 'warning',
};

export function UserStatusBadge({ status }: { status: UserStatus }) {
  const { t } = useI18n();
  return (
    <Badge dot tone={userTones[status]}>
      {t(`userStatus.${status}`)}
    </Badge>
  );
}

export function JobStateBadge({ state }: { state: JobState }) {
  const { t } = useI18n();
  return (
    <Badge dot tone={jobTones[state]}>
      {t(`jobState.${state}`)}
    </Badge>
  );
}

export function BroadcastStatusBadge({ status }: { status: BroadcastStatus }) {
  const { t } = useI18n();
  return (
    <Badge dot tone={broadcastTones[status]}>
      {t(`broadcastStatus.${status}`)}
    </Badge>
  );
}

export function RoleBadges({ granted }: { granted: readonly Role[] }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {roles
        .filter((role) => granted.includes(role))
        .map((role) => (
          <Badge key={role} tone={role === 'user' ? 'neutral' : 'primary'}>
            {t(`role.${role}`)}
          </Badge>
        ))}
    </span>
  );
}
