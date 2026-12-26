# Instructions for coding agents

The rules for work in `nmime/nest-react-boilerplate`. Conventions hold for people too. Files for single tools, such as
`CLAUDE.md`, only point here.

## Maintainer rules

- Work only in this repository unless the maintainer assigns another one. Before you edit, commit or push, check the
  repository, the current branch, `HEAD` and the current `main`.
- Never expose secrets, tokens, credentials, real `.env*` values or full environment dumps.
- Do not deploy, publish packages or images, rotate credentials, run destructive database commands or spend money
  unless the maintainer asks for exactly that in the current task.
- Do not use Copilot, Copilor, Cursor, or any external AI coding assistant. Tool instruction files in this repo are
  redirect-only adapters to this policy.
- Commits made by repository agents have the author and the committer
  `nmime <66474195+nmime@users.noreply.github.com>`. Set both before committing and verify with
  `git show --format=fuller --no-patch HEAD`. Never rewrite the identity of a human contributor.
- No `Co-authored-by`, no `Signed-off-by`, and no bot, automation or assistant trailers.
- Branch from the current `main` as `<type>/<kebab-case>` with `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `ci`,
  `perf`, `build`, `revert`, `release` or `hotfix`. Never use `codex`, `claude` or another assistant or vendor name in it.
- Never force-push `main`. `main` and production are read-only until the maintainer approves each single merge or
  production write. Finish the work and show the reviewed result before you ask.

## Layout

- `apps/`: `backend` (api, worker, bot, cli), `web`, `admin`, `e2e`
- `libs/common/`: `contracts`, `i18n`. `libs/backend/`: `core`, `database`, `jobs`, `audit`, `notifications`, `auth`,
  `broadcasts`, `telegram`, `notes` (the example). `libs/frontend/`: `ui`, `client`
- `deploy/`: Docker files and the Helm chart. `docs/`, `openspec/specs/`, `tools/`
- Imports go one way only, in the order of [docs/architecture.md](docs/architecture.md#layers). ESLint checks platforms,
  layers and cycles.

## Commands

Work on one project at a time. The filter is the package name; the other targets are the same everywhere.

```bash
pnpm --filter @app/notes run typecheck
pnpm --filter @app/notes run lint
pnpm --filter @app/notes run test
pnpm --filter @app/notes exec vitest run src/x.spec.ts --maxWorkers=1
pnpm --filter @app/notes run test:int      # needs Docker, or TEST_DATABASE_URL and TEST_REDIS_URL
pnpm exec prettier --write <files you changed>
```

Whole-workspace checks, image builds and browser tests belong to CI. Use Node from `.nvmrc` and the pnpm version in
`package.json` through Corepack; install with `pnpm install --frozen-lockfile`.

## Conventions

- Files under 300 lines; 400 is an error. Named exports. One `src/index.ts` per lib and no other barrels.
- No interface or token for a single implementation, no option without a user, no code without a consumer.
- Comments explain a reason that the code cannot show.
- Strict TypeScript. No `any`; use `unknown`. No `as` where a type guard is cheap.
- Imports have no file extension, except in `tools/` and `apps/backend/dev.ts`, which plain Node runs.
- `process.env` is read only in files named `config.ts` and in `telemetry.ts`. Log through Nest's `Logger`, not `console`.
- Endpoints are defined in `@app/contracts` and bound with `@Route`. Errors are thrown: `notFound()`, `conflict()` and
  the others from `@app/core`. No result types.
- Entities use `defineEntity`, ids come from `newId()`, absent is `NULL`, tables are plural snake_case. Every query of
  user data names the owner.
- Side effects outside the database go through a job, enqueued in the transaction of the change. Handlers are idempotent.
- Every change an administrator makes to an account writes an audit event in the same transaction.
- Texts for people live in `i18n/en.json` and `i18n/ru.json`. Colours come from `libs/frontend/ui/src/tokens.css`.
- Specs sit beside the source: `x.spec.ts` without I/O, `x.int.spec.ts` with PostgreSQL and Redis. No tests that read
  source text or count files.
- Third-party versions are exact and written once, in the catalog of `pnpm-workspace.yaml`.
- Never edit an applied migration. Add a new one.

## How to add things

- A feature, an endpoint, a page, a table: [docs/adding-a-feature.md](docs/adding-a-feature.md)
- A job, an e-mail, a Telegram message: [docs/jobs-and-messages.md](docs/jobs-and-messages.md)
- A sign-in provider, a permission: [docs/auth.md](docs/auth.md). A variable: [docs/configuration.md](docs/configuration.md)
- A language, or removing a part: [docs/removing-things.md](docs/removing-things.md)

## Done means

- The change is as small as the task and covered by a test that fails without it.
- Types, lint and unit tests of the changed projects pass, and changed files are formatted.
- `.env.example`, `docs/` and `openspec/specs/` match the new behaviour.
- The report names what was run, what was not run, and what is still open.
