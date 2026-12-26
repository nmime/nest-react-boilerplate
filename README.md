# Nest React Boilerplate

A template for a full product: an API, a background worker, a Telegram bot, a user app that also runs as a Telegram
Mini App, and an admin console. Accounts, sign-in, sessions, roles, an audit log, e-mail, background jobs and
broadcasts work from the start. One small feature, notes, shows how the parts fit together.

## Stack

| Part     | Used                                                                    |
| -------- | ----------------------------------------------------------------------- |
| Language | TypeScript, ESM everywhere, Node 24                                     |
| Backend  | NestJS on Fastify, MikroORM, PostgreSQL, Redis, grammY                  |
| Frontend | React, Vite, TanStack Router and Query, Tailwind, Radix                 |
| Shared   | zod schemas: one definition per endpoint for the server and the clients |
| Tests    | Vitest, a real PostgreSQL and Redis for integration tests, Playwright   |
| Tooling  | pnpm workspaces, Nx for caching, affected runs and import boundaries    |
| Delivery | two Docker images, one Helm chart, GitHub Actions and GitLab CI         |

## Quick start

You need Docker and the Node version in `.nvmrc`.

```bash
corepack enable
pnpm install
pnpm dev
```

`pnpm dev` starts PostgreSQL, Redis and a mail catcher, migrates and seeds the database, then runs everything with
reload. No `.env` file is needed; copy `.env.example` to `.env` only to change something.

| What          | Where                            |
| ------------- | -------------------------------- |
| User app      | <http://localhost:5173>          |
| Admin console | <http://localhost:5173/admin/>   |
| API reference | <http://localhost:3000/api/docs> |
| Sent e-mails  | <http://localhost:58025>         |

Sign in as `user@example.com` or as the owner `admin@example.com`. The password of both is `password1234`.
Set `TELEGRAM_BOT_TOKEN` in `.env` to run the bot as well; it polls, so it needs no public address.

## Map

| Folder                       | Package              | What it is                                                    |
| ---------------------------- | -------------------- | ------------------------------------------------------------- |
| `apps/backend`               | `@app/backend`       | One bundle with four entry points: api, worker, bot, cli      |
| `apps/web`                   | `@app/web`           | User app for the browser and the Telegram Mini App            |
| `apps/admin`                 | `@app/admin`         | Admin console, served under `/admin/`                         |
| `apps/e2e`                   | `@app/e2e`           | Playwright tests against a running stack                      |
| `libs/common/contracts`      | `@app/contracts`     | Endpoints, schemas, permissions, problem codes, product name  |
| `libs/common/i18n`           | `@app/i18n`          | Languages, message format, catalog check                      |
| `libs/backend/core`          | `@app/core`          | Config, logs, errors, HTTP kit, health, Redis, periodic tasks |
| `libs/backend/database`      | `@app/database`      | MikroORM setup, all migrations, test databases                |
| `libs/backend/jobs`          | `@app/jobs`          | Durable background jobs in PostgreSQL                         |
| `libs/backend/audit`         | `@app/audit`         | Who changed what                                              |
| `libs/backend/notifications` | `@app/notifications` | E-mail and Telegram messages: templates and delivery          |
| `libs/backend/auth`          | `@app/auth`          | Accounts, sessions, sign-in methods, user administration      |
| `libs/backend/broadcasts`    | `@app/broadcasts`    | One message to many accounts                                  |
| `libs/backend/telegram`      | `@app/telegram`      | The bot                                                       |
| `libs/backend/notes`         | `@app/notes`         | The example feature: copy it, then delete it                  |
| `libs/frontend/ui`           | `@app/ui`            | Design tokens and components                                  |
| `libs/frontend/client`       | `@app/client`        | Typed API client, query hooks, session, language, theme       |

## Daily commands

```bash
pnpm --filter @app/notes run test        # unit tests of one project; also: lint, typecheck, test:int
pnpm check                               # format, lint, types and unit tests of everything
pnpm test:int                            # integration tests; starts containers unless TEST_* URLs are set
pnpm test:e2e                            # browser tests against http://localhost:5173 (E2E_BASE_URL changes it)
pnpm db:new AddNoteColor                 # write a migration for the changed entities
pnpm db:migrate                          # apply the pending migrations
pnpm db:reset                            # drop the local database, migrate and seed again
pnpm openapi > openapi.json              # print the OpenAPI document
pnpm infra:down                          # stop PostgreSQL, Redis and the mail catcher
```

## Start your own product

1. Create your repository from this one and give it a name. This changes the product name, the npm scope, the
   database, the images and the chart:

   ```bash
   pnpm infra:down
   pnpm rename --name "Acme Notes" --slug acme-notes --scope @acme --database acme
   pnpm install
   pnpm format
   ```

2. Replace what still names this repository's owner: `LICENSE`, `.mailmap`, `.github/CODEOWNERS`, `repository` in
   `package.json`, `image.repository` in `deploy/helm/values.yaml`, `SECURITY.md` and the maintainer rules in `AGENTS.md`.
3. Choose the sign-in methods. E-mail and password always work; Google and Telegram turn on when their variables are
   set. See [Sign-in and accounts](docs/auth.md).
4. Build your first feature next to the notes example, then delete the example. See
   [Adding a feature](docs/adding-a-feature.md) and [Removing things](docs/removing-things.md).

## Documentation

- [Architecture](docs/architecture.md): processes, layers, the path of a request, decisions
- [Adding a feature](docs/adding-a-feature.md) and [Removing things](docs/removing-things.md)
- [Configuration](docs/configuration.md): every environment variable
- [Sign-in and accounts](docs/auth.md) and [Jobs and messages](docs/jobs-and-messages.md)
- [Testing](docs/testing.md) and [Deployment](docs/deployment.md)
- Recipe: [Multi-tenancy](docs/recipes/multi-tenancy.md)
- [openspec/specs](openspec/specs): the behaviour that must not change by accident
- [Contributing](CONTRIBUTING.md), [Security](SECURITY.md) and the rules for coding agents in [AGENTS.md](AGENTS.md)

## Coming from 1.x

This is a new code base, not an upgrade. There is no migration path for code or data. The old tree stays available
at the tag `v1.25.0`.
