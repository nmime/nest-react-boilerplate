import {
  type AppQueryClient,
  ensureSession,
  type I18n,
  importWithRetry,
  parseSearch,
  searchOf,
  stringifySearch,
} from '@app/client';
import { authApi, idSchema, notesApi, returnToSchema } from '@app/contracts';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  notFound,
  Outlet,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { z } from 'zod';
import { AuthLayout } from './auth/auth-layout';
import { settingsTabs } from './settings/tabs';
import { SessionSync } from './shell/session-sync';
import { Shell } from './shell/shell';
import { Loading, NotFound, RouteError } from './shell/states';
import type { Telegram } from './telegram/telegram';

export interface AppContext {
  client: AppQueryClient;
  i18n: I18n;
  /** Null in a normal browser. */
  telegram: Telegram | null;
}

/** Every page is a chunk of its own. */
const page = <Module extends Record<string, unknown>, Name extends keyof Module & string>(
  load: () => Promise<Module>,
  name: Name,
) => ({ component: lazyRouteComponent(() => importWithRetry(load, { reload: false }), name) });

const root = createRootRouteWithContext<AppContext>()({
  component: (): ReactNode => (
    <>
      <SessionSync />
      <Outlet />
    </>
  ),
});

const home = createRoute({
  getParentRoute: () => root,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/notes', replace: true });
  },
});

// `error` is the problem code of a failed provider sign-in. A constant, because inline the router loses its type.
const guestSearch = searchOf(z.object({ returnTo: returnToSchema, error: z.string().max(64) }));

/** Only for guests: somebody who is signed in, or has just signed in here, goes on to `returnTo`. */
const guest = createRoute({
  getParentRoute: () => root,
  id: 'guest',
  validateSearch: guestSearch,
  beforeLoad: async ({ context, search: { returnTo = '/' } }) => {
    // Without an answer from the API the forms are still the best thing to show.
    const user = await ensureSession(context.client).catch(() => null);
    if (user) throw redirect({ href: returnTo, replace: true });
  },
  component: AuthLayout,
});

/** Links from e-mails: they work with and without a session. */
const linked = createRoute({
  getParentRoute: () => root,
  id: 'linked',
  validateSearch: searchOf(authApi.verifyEmail.schemas.body.pick({ token: true })),
  component: AuthLayout,
});

/** Needs an account; everybody else signs in first and comes back. */
const account = createRoute({
  getParentRoute: () => root,
  id: 'account',
  beforeLoad: async ({ context, location }) => {
    if (await ensureSession(context.client)) return;
    throw redirect({ to: '/sign-in', search: { returnTo: location.publicHref }, replace: true });
  },
  component: Shell,
});

const inGuest = { getParentRoute: () => guest };
const inLinked = { getParentRoute: () => linked };
const inAccount = { getParentRoute: () => account };

/** Every page of the app: the parent is the guard. The main navigation is in `navigation.ts`. */
const routeTree = root.addChildren([
  home,
  guest.addChildren([
    createRoute({ ...inGuest, path: '/sign-in', ...page(() => import('./auth/sign-in-page'), 'SignInPage') }),
    createRoute({ ...inGuest, path: '/register', ...page(() => import('./auth/register-page'), 'RegisterPage') }),
    createRoute({ ...inGuest, path: '/check-inbox', ...page(() => import('./auth/inbox-page'), 'InboxPage') }),
    createRoute({ ...inGuest, path: '/forgot-password', ...page(() => import('./auth/forgot-page'), 'ForgotPage') }),
  ]),
  linked.addChildren([
    createRoute({ ...inLinked, path: '/verify-email', ...page(() => import('./auth/verify-page'), 'VerifyPage') }),
    createRoute({ ...inLinked, path: '/reset-password', ...page(() => import('./auth/reset-page'), 'ResetPage') }),
  ]),
  account.addChildren([
    createRoute({
      ...inAccount,
      path: '/notes',
      validateSearch: searchOf(notesApi.list.schemas.query.pick({ search: true })),
      ...page(() => import('./notes/notes-page'), 'NotesPage'),
    }),
    createRoute({ ...inAccount, path: '/notes/new', ...page(() => import('./notes/new-note-page'), 'NewNotePage') }),
    createRoute({
      ...inAccount,
      path: '/notes/$id',
      beforeLoad: ({ params }) => {
        if (!idSchema.safeParse(params.id).success) throw notFound();
      },
      ...page(() => import('./notes/note-page'), 'NotePage'),
    }),
    createRoute({
      ...inAccount,
      path: '/settings',
      // `error` is the problem code of a provider that could not be connected.
      validateSearch: searchOf(z.object({ tab: z.enum(settingsTabs), error: z.string().max(64) })),
      ...page(() => import('./settings/settings-page'), 'SettingsPage'),
    }),
  ]),
]);

export function createAppRouter(context: AppContext, history?: RouterHistory) {
  return createRouter({
    routeTree,
    context,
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
  interface HistoryState {
    /** The address a message was just sent to. Kept out of the URL, which ends up in logs. */
    email?: string;
  }
}
