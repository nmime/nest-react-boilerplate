import { QueryBoundary, useApiQuery, useFormatters, useI18n, useSession } from '@app/client';
import { jobsApi, jobStates, usersApi } from '@app/contracts';
import { Link, type LinkProps } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { RecentEvents } from '../audit/recent-events';
import { Page } from '../shared/page';

export function DashboardPage() {
  const { t } = useI18n();
  const { can } = useSession();
  return (
    <Page title={t('nav.dashboard')}>
      <div className="grid gap-6">
        {can('users:read') && <UserFigures />}
        {can('jobs:read') && <JobFigures />}
        {can('audit:read') && <RecentEvents title={t('dashboard.events')} />}
      </div>
    </Page>
  );
}

function UserFigures() {
  const { t } = useI18n();
  const query = useApiQuery(usersApi.stats, {});
  return (
    <Figures title={t('nav.users')}>
      <QueryBoundary query={query}>
        {({ total, blocked, createdLast7Days, activeLast24Hours }) => (
          <FigureGrid>
            <Figure label={t('userStatus.active')} value={total - blocked} to="/users" search={{ status: 'active' }} />
            <Figure label={t('userStatus.blocked')} value={blocked} to="/users" search={{ status: 'blocked' }} />
            <Figure label={t('dashboard.created')} value={createdLast7Days} />
            <Figure label={t('dashboard.seen')} value={activeLast24Hours} />
          </FigureGrid>
        )}
      </QueryBoundary>
    </Figures>
  );
}

function JobFigures() {
  const { t } = useI18n();
  const query = useApiQuery(jobsApi.stats, {});
  return (
    <Figures title={t('nav.jobs')}>
      <QueryBoundary query={query}>
        {({ byState }) => (
          <FigureGrid>
            {jobStates.map((state) => (
              <Figure
                key={state}
                label={t(`jobState.${state}`)}
                value={byState[state]}
                alarming={state === 'dead' && byState[state] > 0}
                to="/jobs"
                search={{ state }}
              />
            ))}
          </FigureGrid>
        )}
      </QueryBoundary>
    </Figures>
  );
}

function Figures({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function FigureGrid({ children }: { children: ReactNode }) {
  return (
    <ul className="grid grid-cols-2 overflow-hidden rounded-lg border border-border bg-card lg:grid-cols-4">
      {children}
    </ul>
  );
}

interface FigureProps extends Pick<LinkProps, 'to' | 'search'> {
  label: string;
  value: number;
  alarming?: boolean;
}

function Figure({ label, value, alarming = false, to, search }: FigureProps) {
  const { number } = useFormatters();
  const content = (
    <>
      <span className="text-muted-foreground">{label}</span>
      <span className={`text-xl font-semibold tabular-nums ${alarming ? 'text-destructive' : ''}`}>
        {number(value)}
      </span>
    </>
  );
  const className = 'flex h-full flex-col gap-0.5 px-4 py-3';
  return (
    <li className="border-border not-first:border-l max-lg:nth-3:border-l-0 max-lg:nth-[n+3]:border-t">
      {to ? (
        <Link to={to} search={search} className={`${className} transition-colors hover:bg-muted`}>
          {content}
        </Link>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  );
}
