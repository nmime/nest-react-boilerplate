# Removing things

Work through one section at a time: delete the folders, edit the files, run `pnpm install`, then
`pnpm --filter <package> run typecheck` for each package you touched. The compiler finds most forgotten places. In
`apps/e2e/src` delete or change the browser tests of the part.

Before the first production database exists, delete the tables from
`libs/backend/database/src/migrations/Migration20261226000000Baseline.ts` and run `pnpm db:reset`. Later, remove the entities
and run `pnpm db:new DropXxx`.

## Notes, the example

Delete `libs/backend/notes`, `apps/web/src/notes` and `libs/common/contracts/src/notes.api.ts`. Table: `notes`.

| File                                         | Remove                                                  |
| -------------------------------------------- | ------------------------------------------------------- |
| `libs/common/contracts/src/index.ts`         | the import, the export and the entry in `allEndpoints`  |
| `apps/backend/package.json`                  | `@app/notes`                                            |
| `apps/backend/src/features.ts`               | `notesEntities`, `NotesModule`                          |
| `apps/backend/src/cli/accounts.ts`, `cli.ts` | the notes in `seed` and the word in the usage text      |
| `apps/web/src/router.tsx`                    | the three `/notes` routes; point `home` to another page |
| `apps/web/src/navigation.ts`                 | the entry                                               |
| `apps/web/src/i18n/en.json`, `ru.json`       | `nav.notes`, `notes.*`                                  |

Tests use notes as their sample: `cli.int.spec.ts` in `apps/backend/src/cli`; `testing/api-stub.ts` and `auth/sign-in.spec.tsx` in
`apps/web/src`; `endpoint.spec.ts`, `openapi.spec.ts` and `schemas.spec.ts` in `libs/common/contracts/src`; the specs of
`libs/frontend/client/src`. Point them to endpoints of your own feature. So build that feature first.

## Telegram

To switch it off, leave the `TELEGRAM_*` variables empty. Nothing else is needed. To remove the code:

**The bot.** Delete `libs/backend/telegram` and `apps/backend/src/bot`. Edit `apps/backend/package.json` (`@app/telegram`,
`grammy`), `apps/backend/vite.config.ts` (`bot`), `apps/backend/dev.ts` (`entries`) and `apps.bot` in both values files of
`deploy/helm`. In its templates remove `app.isPollingBot` and the webhook path.

**The Mini App.** Delete `apps/web/src/telegram`. Then, in `apps/web`:

- `package.json`: `@tma.js/sdk`. `vite.config.ts` and `src/boot.ts`: `bootTelegramTheme`, and its case in `boot.spec.ts`
- `src/main.tsx`, `src/app.tsx`, `src/router.tsx`, `src/testing/render-app.tsx`: `launch` and `telegram`
- `src/settings/connections.tsx`, `src/shared/unsaved-guard.tsx`, `src/shell/account-menu.tsx`: `useTelegram`
- `src/i18n`: `telegram.*`, `settings.connections.useBrowser`

In `deploy/docker/nginx.conf.template` and `smoke.sh` replace `https://web.telegram.org` in `frame-ancestors` with nothing.

**Sign-in and linking.** Delete `telegram.service.ts` and its spec in `libs/backend/auth/src`. Then:

- `libs/common/contracts/src/me.api.ts`: `telegram` in `identityProviders`, `createTelegramLink`
- `libs/common/contracts/src/auth.api.ts`: `telegramBot`, `telegramMiniApp`
- `libs/backend/auth`: `auth.module.ts`, `auth.controller.ts`, `me.controller.ts`, `index.ts`, `config.ts` (`telegramAuthConfig`,
  `TELEGRAM_CLIENT_*`), `oidc-client.ts` (`telegram`), `cookies.ts` (`embedded`), `entities.ts` and `one-time-tokens.ts` (`link-telegram`)
- `@tma.js/init-data-node` in the `package.json` of `libs/backend/auth` and `apps/backend`
- `apps/web/src/auth/providers.tsx`, `apps/web/src/settings/connections.tsx` (`ConnectTelegramBot`, `viaBot`), and
  `settings.connections.openTelegram` in the catalogs; `signIn.provider.telegram` and `provider.telegram` in `apps/admin/src/i18n`

If you had users, delete their Telegram identities first: `delete from user_identities where provider = 'telegram'`.

**Messages.** In `libs/backend/notifications/src` delete `telegram-api.ts`, `telegram-pace.ts` and the spec. Remove every
`telegram` part from `jobs.ts`, `handlers.ts`, `message-delivery.ts`, `notification-sender.ts`, `templates.ts`, `config.ts`,
`notifications.module.ts` and `index.ts`. Remove the channel from `broadcasts.api.ts` in the contracts, `addressOf`, `send` and
`findRecipients` in `libs/backend/broadcasts/src`, `channel.telegram` in `apps/admin/src/i18n`, and `worker.int.spec.ts`.

At the end remove the packages from the catalog in `pnpm-workspace.yaml` and the variables from `.env.example`.

## Broadcasts

Delete `libs/backend/broadcasts`, `apps/admin/src/broadcasts` and `libs/common/contracts/src/broadcasts.api.ts`.
Table: `broadcasts`.

| File                                           | Remove                                                                                                        |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `libs/common/contracts/src/index.ts`           | the import, the export and the entry in `allEndpoints`                                                        |
| `libs/common/contracts/src/permissions.ts`     | `broadcasts:read`, `broadcasts:write`, also in the roles                                                      |
| `libs/common/contracts/src/problem.ts`         | `broadcast_not_editable`, and its texts in `libs/backend/core`, `apps/web`, `apps/admin`                      |
| `apps/backend/package.json`, `src/features.ts` | the package; the entities and both modules                                                                    |
| `apps/backend/src/worker/worker.int.spec.ts`   | the case that sends a broadcast; use a job of your own                                                        |
| `apps/admin/src/router.tsx`                    | the three routes                                                                                              |
| `apps/admin/src/shared/labels.tsx`             | `BroadcastStatusBadge`, `broadcastTones`                                                                      |
| `apps/admin/src/audit/event-labels.ts`         | two actions and one target type                                                                               |
| `apps/admin/src/i18n`                          | `nav.broadcasts`, `broadcast*`, `channel.*`, `audience.*`, `auditAction.broadcast.*`, `auditTarget.broadcast` |

The `broadcast` templates in `libs/backend/notifications/src/templates.ts` and `MessageDelivery` in its `index.ts` then have no
other user. `broadcast` is the only Telegram template: put your own in its place, or remove Telegram messages too.

## The admin console

Delete `apps/admin`. Edit `Dockerfile` (the lines with `apps/admin`), `tools/dev.ts` (the filter and the printed address),
`apps/web/vite.config.ts` (the `/admin/` proxy), `deploy/docker/nginx.conf.template` (two locations, three maps),
`deploy/docker/smoke.sh` and `signInPage` in `libs/backend/auth/src/provider-sign-in.service.ts`.

The `/api/admin` endpoints stay and are still guarded. Roles can then be given only with `grant-role` or through the api.

## Russian

Delete the five `ru.json` files: in `src/i18n` of `apps/web`, `apps/admin`, `libs/backend/core`, `libs/backend/notifications` and
`libs/backend/telegram`. Then remove `ru` from:

- `libs/common/i18n/src/locales.ts`: `locales` and `localeNames`
- `apps/web/src/i18n/catalogs.ts` and `apps/admin/src/i18n/catalogs.ts`
- `libs/backend/core/src/http/problem.filter.ts` and `input.ts`
- `libs/backend/notifications/src/templates.ts` and `libs/backend/telegram/src/texts.ts`
- `apps/web/index.html` and `language` in `apps/web/src/boot.ts`
- the catalog specs, and the specs that switch the language

With existing data, first delete drafts of broadcasts for Russian readers, then set `locale` in `users` and `audience_locale` in
`broadcasts` from `ru` to `en`. The language menus of the apps and the `/language` command then offer one choice; remove them if
you do not plan another language.

To **add** a language, go through the same list and add instead. `Record<Locale, ...>` types name most missing places.
