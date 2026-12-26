# Architecture

## Processes

The backend is one package and one bundle with several entry points. They share all libraries and one database.

| Process | Entry point                       | Dev port | Does                                                              |
| ------- | --------------------------------- | -------- | ----------------------------------------------------------------- |
| api     | `apps/backend/src/api/main.ts`    | 3000     | Serves `/api`                                                     |
| worker  | `apps/backend/src/worker/main.ts` | 3001     | Runs jobs and periodic tasks; its port answers only health probes |
| bot     | `apps/backend/src/bot/main.ts`    | 3002     | Talks to Telegram by webhook or by polling                        |
| cli     | `apps/backend/src/cli/main.ts`    | -        | Migrations, seed, `grant-role`, OpenAPI; runs once and ends       |

`apps/backend/src/features.ts` lists every feature once: entities for all processes, HTTP modules for the api, handlers
and tasks for the worker.

Every process answers `/live` (the process runs) and `/ready` (the database answers). On `SIGTERM` it reports "not
ready", waits `SHUTDOWN_DRAIN_MS`, ends its requests and jobs, and exits.

`apps/web` and `apps/admin` are static files. In production nginx serves both and passes `/api` to the api, so the
browser sees one origin. In development Vite does the same.

## Layers

An import may only go to the left:

```text
backend:   common <- core <- database <- audit <- jobs <- notifications <- auth <- broadcasts, telegram, notes <- apps/backend
frontend:  common <- ui, client <- apps/web, apps/admin
```

`common` is `@app/contracts` and `@app/i18n`. The `nx.tags` in each `package.json` name the platform and the layer,
and the lint rule `@nx/enforce-module-boundaries` checks them. It knows layers, not each arrow: inside the backend
features the order above is a convention, and import cycles are errors.

One exception reads upwards with plain SQL: the audit list takes the name of the actor from `users`, a table of `auth`.

## From contract to page

One endpoint, for example "create a note", is defined once and used on both sides.

1. `libs/common/contracts/src/notes.api.ts` describes method, path, access and the zod schemas.
2. The page calls `useApiMutation(notesApi.create)`. The type of the request comes from the schema, and the form uses the
   same schema to check its fields.
3. nginx passes `/api` on. In the api the kit in `libs/backend/core/src/http/kit.ts` handles the request in this order:
   request id, CORS, security headers, cookies, rate limit, CSRF check.
4. `AccessGuard` resolves the session and checks `access`: `public`, `user` or a permission. A handler with neither
   `@Route` nor `@Internal` is refused.
5. `@Input()` parses params, query and body. Unknown fields are dropped; a mismatch is a 422 with the field names.
6. The controller calls the service. The service uses the `EntityManager` of this request.
7. The result passes the response schema, so a field that the contract does not name never leaves the process.
8. Whatever is thrown becomes `application/problem+json` (RFC 9457) with a `code` from the closed list in
   `libs/common/contracts/src/problem.ts`. The text is already in the language of the
   person, so the page shows it as it is.

The request id is in the log lines, in the `x-request-id` header, in problem bodies, in audit events and in calls to
other services.

## Decisions

| Decision                                 | Reason                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| One database, one migration folder       | One transaction can cover a change, its audit event and its jobs                     |
| Sessions in PostgreSQL, opaque tokens    | One query gives session and account; blocking or a new password takes effect at once |
| The jobs table is also the outbox        | A job exists exactly when the change commits; there is no broker to run              |
| Contracts instead of generated clients   | Types follow the schema in the editor; no generated files, no build step             |
| Redis only for short-lived state         | Limits, single-use marks and locks. Without Redis the api stays ready; see below     |
| One bundle, one backend image            | Every process runs the same code version                                             |
| Libraries are source, not built packages | One build per app, and no stale output                                               |
| No tenancy                               | Most products do not need it, and it touches every query. See the [recipe][tenancy]  |

[tenancy]: recipes/multi-tenancy.md

## Without Redis

Password and provider sign-in keep working, and their limits are off. The rate limit per client address stays, because
each process counts for itself. Mini App sign-in and the bot need Redis: both must see each message only once.
