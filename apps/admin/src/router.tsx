import {
  type AppQueryClient,
  ensureSession,
  importWithRetry,
  type MessageKey,
  parseSearch,
  searchOf,
  stringifySearch,
} from '@app/client';
import { auditApi, broadcastsApi, jobsApi, type Me, type Permission, returnToSchema, usersApi } from '@app/contracts';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';
import { LayoutDashboard, ListChecks, type LucideIcon, Megaphone, ScrollText, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { z } from 'zod';
import { ConsoleLayout } from './shell/console-layout';
import { ForbiddenError, Loading, NotFound, RouteError } from './shell/states';

interface PageOptions<Module> {
  load: () => Promise<Module>;
  component: keyof Module & string;
  /** Without it the navigation entry is hidden and the page answers "forbidden". */
  permission?: Permission;
  /** Entry of the main navigation; pages below another page have none. */
  nav?: { label: MessageKey; icon: LucideIcon };
}

function page<Module extends Record<string, unknown>>({ load, component, permission, nav }: PageOptions<Module>) {
  return {
    component: lazyRouteComponent(() => importWithRetry(load, { reload: false }), component),
    beforeLoad: ({ context }: { context: { me: Me } }) => {
      if (permission && !context.me.permissions.includes(permission)) throw new ForbiddenError();
    },
    staticData: { permission, nav },
  };
}

const rootRoute = createRootRouteWithContext<{ client: AppQueryClient }>()({ component: Outlet });

// `error` is the problem code of a failed provider sign-in.
const signInSearch = searchOf(z.object({ returnTo: returnToSchema, error: z.string().max(64) }));

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  validateSearch: signInSearch,
  beforeLoad: async ({ context, search }) => {
    if (await ensureSession(context.client)) throw redirect({ href: search.returnTo ?? '/', replace: true });
  },
  component: lazyRouteComponent(
    () => importWithRetry(() => import('./sign-in/sign-in-page'), { reload: false }),
    'SignInPage',
  ),
});

const consoleRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'console',
  beforeLoad: async ({ context, location }) => {
    const me = await ensureSession(context.client);
    if (!me) throw redirect({ to: '/sign-in', search: { returnTo: location.publicHref }, replace: true });
    return { me };
  },
  component: (): ReactNode => <ConsoleLayout pages={pages} />,
});
const getParentRoute = () => consoleRoute;

/** Every page of the console. The navigation shows those with `nav`, in this order. */
const pages = [
  createRoute({
    getParentRoute,
    path: '/',
    ...page({
      load: () => import('./dashboard/dashboard-page'),
      component: 'DashboardPage',
      nav: { label: 'nav.dashboard', icon: LayoutDashboard },
    }),
  }),
  createRoute({
    getParentRoute,
    path: '/users',
    validateSearch: searchOf(usersApi.list.schemas.query),
    ...page({
      load: () => import('./users/users-page'),
      component: 'UsersPage',
      permission: 'users:read',
      nav: { label: 'nav.users', icon: Users },
    }),
  }),
  createRoute({
    getParentRoute,
    path: '/users/$id',
    ...page({ load: () => import('./users/user-page'), component: 'UserPage', permission: 'users:read' }),
  }),
  createRoute({
    getParentRoute,
    path: '/broadcasts',
    validateSearch: searchOf(broadcastsApi.list.schemas.query),
    ...page({
      load: () => import('./broadcasts/broadcasts-page'),
      component: 'BroadcastsPage',
      permission: 'broadcasts:read',
      nav: { label: 'nav.broadcasts', icon: Megaphone },
    }),
  }),
  createRoute({
    getParentRoute,
    path: '/broadcasts/new',
    ...page({
      load: () => import('./broadcasts/new-broadcast-page'),
      component: 'NewBroadcastPage',
      permission: 'broadcasts:write',
    }),
  }),
  createRoute({
    getParentRoute,
    path: '/broadcasts/$id',
    ...page({
      load: () => import('./broadcasts/broadcast-page'),
      component: 'BroadcastPage',
      permission: 'broadcasts:read',
    }),
  }),
  createRoute({
    getParentRoute,
    path: '/jobs',
    validateSearch: searchOf(jobsApi.list.schemas.query),
    ...page({
      load: () => import('./jobs/jobs-page'),
      component: 'JobsPage',
      permission: 'jobs:read',
      nav: { label: 'nav.jobs', icon: ListChecks },
    }),
  }),
  createRoute({
    getParentRoute,
    path: '/audit',
    validateSearch: searchOf(auditApi.list.schemas.query),
    ...page({
      load: () => import('./audit/audit-page'),
      component: 'AuditPage',
      permission: 'audit:read',
      nav: { label: 'nav.audit', icon: ScrollText },
    }),
  }),
] as const;

export function createAppRouter(client: AppQueryClient, history?: RouterHistory) {
  return createRouter({
    routeTree: rootRoute.addChildren([signInRoute, consoleRoute.addChildren(pages)]),
    context: { client },
    basepath: import.meta.env.BASE_URL,
    history,
    parseSearch,
    stringifySearch,
    defaultPreload: 'intent',
    defaultPendingMs: 300,
    defaultPendingComponent: Loading,
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: NotFound,
    scrollRestoration: true,
  });
}
export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
  interface StaticDataRouteOption {
    permission?: Permission | undefined;
    nav?: { label: MessageKey; icon: LucideIcon } | undefined;
  }
  interface HistoryState {
    /** Set on a list page that was reached with "Next", so that "Previous" can go back in the history. */
    paged?: boolean;
  }
}
