# Configuration

All settings are environment variables. They are read once at start, in the `config.ts` files of the libraries. An
empty variable counts as unset. A wrong or missing value stops the process with a message that names every problem.

Locally, `pnpm dev` and the `db:*` scripts read `.env` in the root of the repository, if there is one. The containers
read only their environment.

## Development and hardened mode

`NODE_ENV` decides which defaults exist. Unset, `development` and `test` are relaxed. Every other value, also `staging`
or a typing mistake, is **hardened**: the variables marked "required" below have no default and `PUBLIC_URL` must be
https. The images set `NODE_ENV=production`.

Hardened mode also writes logs as JSON, listens on all addresses, hides the API reference and refuses `seed` and
`migration:new`.

## Backend variables

"All" means api, worker and bot.

| Variable                      | Read by                       | Default in development                        | Hardened                               |
| ----------------------------- | ----------------------------- | --------------------------------------------- | -------------------------------------- |
| `NODE_ENV`                    | all, cli                      | `development`                                 | set it, or the process is not hardened |
| `LOG_LEVEL`                   | all                           | `info`; silent with `NODE_ENV=test`           | `info`                                 |
| `HOST`                        | all                           | `localhost`                                   | `0.0.0.0`                              |
| `CORS_ORIGINS`                | all                           | empty: same origin only                       | the same                               |
| `TRUST_PROXY`                 | all                           | `loopback, linklocal, uniquelocal`            | the same                               |
| `SHUTDOWN_DRAIN_MS`           | all                           | `0`                                           | `5000`                                 |
| `DATABASE_URL`                | all, cli                      | the database of `compose.yaml`                | **required**                           |
| `DATABASE_POOL_MAX`           | all, cli                      | `10`                                          | `10`                                   |
| `REDIS_URL`                   | all, cli `grant-role`, `seed` | the Redis of `compose.yaml`                   | **required**                           |
| `PUBLIC_URL`                  | api, bot                      | `http://localhost:5173`                       | **required**, https, no path           |
| `COOKIE_SECRET`               | api                           | a public value                                | **required**, 32 characters or more    |
| `GOOGLE_CLIENT_ID`            | api                           | unset: Google sign-in is off                  | the same                               |
| `GOOGLE_CLIENT_SECRET`        | api                           | unset                                         | required with the id                   |
| `TELEGRAM_CLIENT_ID`          | api                           | unset: Telegram sign-in in the browser is off | the same                               |
| `TELEGRAM_CLIENT_SECRET`      | api                           | unset                                         | required with the id                   |
| `TELEGRAM_BOT_TOKEN`          | api, worker, bot              | unset: Mini App and messages off, bot not run | the same; the bot process requires it  |
| `TELEGRAM_WEBHOOK_URL`        | bot                           | unset: the bot polls                          | required unless polling is allowed     |
| `TELEGRAM_WEBHOOK_SECRET`     | bot                           | unset                                         | required with the URL                  |
| `TELEGRAM_ALLOW_POLLING`      | bot                           | `true`                                        | `false`                                |
| `SMTP_URL`                    | worker                        | the mail catcher of `compose.yaml`            | **required**                           |
| `MAIL_FROM`                   | worker                        | product name and `no-reply@example.com`       | **required**                           |
| `JOBS_CONCURRENCY`            | worker                        | `5`                                           | `5`                                    |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | all, cli                      | unset: no traces                              | the same                               |
| `OTEL_SERVICE_NAME`           | all, cli                      | `api`, `worker`, `bot` or `cli`               | the same                               |

Details:

- `DATABASE_URL`: TLS is part of the URL. Use `?sslmode=verify-full`, with `&sslrootcert=/path/ca.pem` for a private
  authority. Without `sslmode` the connection is plain. `prefer`, `allow` and `verify-ca` are refused. PgBouncer needs
  [settings of its own](deployment.md#pgbouncer).
- `DATABASE_POOL_MAX`: per process. The sum over all replicas must stay below `max_connections` of the server.
- `JOBS_CONCURRENCY`: handlers at the same time in one worker; also the number of SMTP connections it may open. With 2 or
  more, a broadcast leaves one slot free for other jobs. Keep it below `DATABASE_POOL_MAX`.
- `TRUST_PROXY`: the addresses whose `X-Forwarded-For` is believed: IP addresses, CIDR ranges or the three names in the
  default. Add the ranges of a proxy with public addresses, or all its clients share one rate limit. Sometimes the default
  trusts too much: see [Deployment](deployment.md#client-addresses).
- `CORS_ORIGINS`: full origins, separated by commas. Needed only if another site calls the API from a browser.
- `SMTP_URL`: options go into the query, for example `smtp://user:password@host:587?requireTLS=true`.
- `COOKIE_SECRET` signs only the short-lived cookie of a provider sign-in. A new value ends no session.
- `TELEGRAM_WEBHOOK_SECRET`: 32 to 256 letters, digits, `_` or `-`.
- `OTEL_EXPORTER_OTLP_ENDPOINT`: OTLP over HTTP; only traces are sent, without values in SQL, queries of addresses, Redis
  keys and the token of the bot. The exporter also reads the other standard `OTEL_*`
  variables.

`NODE_ENV=test` is for the browser tests: a built image that accepts plain http and may be seeded.

## Other variables

| Variable            | Read by           | Meaning                                            |
| ------------------- | ----------------- | -------------------------------------------------- |
| `API_UPSTREAM`      | the `web` image   | `host:port` of the api, default `api:3000`         |
| `TEST_DATABASE_URL` | integration tests | A server to test on; unset starts a container      |
| `TEST_REDIS_URL`    | integration tests | The same for Redis                                 |
| `E2E_BASE_URL`      | browser tests     | The stack to test, default `http://localhost:5173` |

The web apps have no settings of their own. They ask the api which sign-in methods are on.

## Adding a variable

1. Add it to the `defineConfig` call in the `config.ts` of the library that uses it, or start a new `config.ts`.
   Secrets use `secret(...)`; a required value has a default only when `hardened` is false.
2. List the `provider` of the config in the module, and inject it with `@Inject(xxxConfig.token)`.
3. Add it to `.env.example` and to the table above. For production, add it to the Secret or to `env` of the chart.
