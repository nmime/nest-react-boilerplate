# Deployment

## Images

The `Dockerfile` has two targets. Both run as a normal user and work with a read-only file system; only `/tmp`
must be writable.

| Image     | Contains                                                    | Port                                               |
| --------- | ----------------------------------------------------------- | -------------------------------------------------- |
| `backend` | api, worker, bot and cli; the argument picks one            | api 3000, worker 3001, bot 3002                    |
| `web`     | nginx with the user app at `/` and the console at `/admin/` | 8080; `API_UPSTREAM` says where `/api` requests go |

Arguments of `backend`: `dist/api.js` (default), `dist/worker.js`, `dist/bot.js`, `dist/cli.js <command>`.

To release, push a tag such as `v1.2.3` on a commit of `main` that passed CI. `.github/workflows/release.yml` builds both
images, scans them, publishes them as `ghcr.io/<owner>/<repository>/{backend,web}:v1.2.3` and creates a GitHub release.
`.gitlab-ci.yml` pushes the images of every commit on the default branch under its hash and does not scan them.

You need PostgreSQL (tested with 18), Redis (tested with 8) and an SMTP server. The chart does not install them.

## Kubernetes

1. Create a Secret in the namespace. Its keys are variables of [Configuration](configuration.md): at least `DATABASE_URL`,
   `REDIS_URL`, `COOKIE_SECRET` and `SMTP_URL`, and the provider secrets and Telegram values you use. A good
   `COOKIE_SECRET` is the output of `openssl rand -base64 48`.
2. Copy `deploy/helm/values.example.yaml` and adapt it. `deploy/helm/values.yaml` explains every setting. `image.tag`,
   `existingSecret` and `env.PUBLIC_URL` are required; `MAIL_FROM` belongs into `env` too, because the worker needs it.
3. Install, and upgrade later with the same command:

   ```bash
   helm upgrade --install app deploy/helm --values my-values.yaml --set image.tag=v1.2.3
   ```

A Job applies the migrations before anything else changes. If it fails, the release stops and the old version keeps running.

- Pods read the Secret at start. After changing it, restart them or change a value in `podAnnotations`.
- The ingress sends the host of `PUBLIC_URL` to `web`, and the path of `TELEGRAM_WEBHOOK_URL` to the bot. Terminate TLS
  there. It must set `X-Forwarded-Proto`, and `X-Forwarded-For` must hold the address of the client.
- The bot is off by default. Turn it on with `apps.bot.enabled`, `env.TELEGRAM_WEBHOOK_URL`, and `TELEGRAM_BOT_TOKEN` and
  `TELEGRAM_WEBHOOK_SECRET` in the Secret. Without a webhook it can poll with one replica.

### Client addresses

Rate limits count by client address, which comes from `X-Forwarded-For`. By default every proxy with a private address is
believed. Set `TRUST_PROXY` yourself in these cases:

- **A load balancer in front replaces the address of the client with a private one of its own and passes `X-Forwarded-For`
  through as it came.** This is usual for balancers that work on TCP. The default then believes what the client wrote, so
  everybody can choose their address and avoid the limits. Let the balancer hand on the real address (PROXY protocol, or
  `externalTrafficPolicy: Local` on the Service of the ingress), or let it overwrite the header. Until then list only the
  ranges of the ingress and of the `web` pods; all clients then share the address of the balancer.
- A proxy with a public address, such as a CDN, is in the chain. Add its ranges, and make sure that nobody can reach you
  around it.
- Clients come from the private network themselves. List the proxies only.

To check, send a request with a made-up header, `curl -H 'X-Forwarded-For: 203.0.113.9' …`, more than 300 times at once. The
log line `Rate limit reached` must show your address, not the made-up one.

### PgBouncer

The api, worker and bot may connect through PgBouncer, also with transaction pooling. Two things need care:

- **`migrate` needs a direct connection**, in `DATABASE_URL` of that command. It changes settings of its session, which a
  pooler loses or gives to somebody else, and the limit for table locks would be gone. With the chart, set
  `migration.enabled` to `false` and run the command yourself before the upgrade.
- PgBouncer refuses the time limits that the processes send when they connect. Allow them in `pgbouncer.ini`, where they are
  dropped, and set them on the role instead:

  ```ini
  ignore_startup_parameters = statement_timeout, idle_in_transaction_session_timeout
  ```

  ```sql
  alter role app set statement_timeout = '30s';
  alter role app set idle_in_transaction_session_timeout = '30s';
  ```

### Argo CD

Point an Application at `deploy/helm` and keep your values, with a fixed `image.tag`, in Git. Argo CD runs the
migration hook as PreSync, before it applies anything else. So the Secret must exist before the first sync: create it
outside this Application, or give it an earlier PreSync wave. With autoscaling the chart leaves `replicas` out, so
Argo CD and the autoscaler do not disagree.

### Without Kubernetes

Run `dist/cli.js migrate` from the new `backend` image, then start api, worker and `web` with the same variables.
`compose.e2e.yaml` shows the order and the health checks. It is not a production file: it relaxes the checks and seeds
accounts with a public password.

## The first owner

Register in the user app and confirm the address, or sign in with Google. Then give the account the role:

```bash
kubectl exec deploy/app-api -- node dist/cli.js grant-role --email you@example.com --role owner
```

`app` is the name of the release. The command refuses an account whose address is not confirmed. After that, owners give
roles in the admin console. There are no seeded accounts in production; `seed` refuses to run there.

## Migrations and rollback

Migrations only go forward. Going back means the previous images on the new schema. During every rollout the old version
also runs on the new schema for a while. So one rule covers both: **a migration must work with the release before it.**

- Add columns as nullable or with a default, and add tables and indexes freely.
- Rename or remove in two releases. First stop using the old column, and ship that. Then drop it with the next release.
- Fill large tables from a job or in batches, not in the migration.
- A statement that waits more than 5 seconds for a table lock fails, so it cannot block all traffic. Run the upgrade again.
- For an index on a large, busy table use `create index concurrently`, in a migration of its own:

  ```ts
  export class Migration20270101000000IndexNotes extends Migration {
    override isTransactional(): boolean {
      return false;
    }
    override up(): void {
      // It waits for every older transaction, which may take longer than the usual 5 seconds and blocks nobody.
      this.addSql('set lock_timeout = 0');
      // An attempt that failed leaves an invalid index with this name.
      this.addSql('drop index concurrently if exists ix__notes__created_at');
      this.addSql('create index concurrently ix__notes__created_at on notes (created_at)');
      this.addSql('reset lock_timeout');
    }
  }
  ```

  Raise `migration.timeoutSeconds` of the chart when the build takes longer than 10 minutes.

- Deployments that overlap take turns: the second `migrate` waits up to 10 minutes for the first one.
- Each migration commits by itself. After a failure the earlier ones of the same run stay applied, and the next run
  continues. Never edit a migration that ran somewhere; add a new one.

To roll back, deploy the previous `image.tag`. Restore a backup only when data is damaged: it loses everything written since.

## Backups

Everything that matters is in PostgreSQL. Use the backups of your provider with point-in-time recovery, or `pg_dump` at
least daily, and store them in another place. Try a restore before launch and then regularly. Redis needs no backup.
Keep `COOKIE_SECRET` and the other values of the Secret in a password store.

## What to watch

| Signal                                                    | Means                                                          |
| --------------------------------------------------------- | -------------------------------------------------------------- |
| `/ready` fails                                            | the process does not reach the database, or it is stopping     |
| answers with status 5xx, log line `Request failed`        | a bug or a broken dependency                                   |
| log line `Jobs are late`                                  | no worker runs, or it cannot keep up                           |
| log line `Gave up on job`, dead jobs in the admin console | work that will not happen without you                          |
| log line `Redis is unavailable`                           | limits are off; Mini App sign-in and the bot do not work       |
| dead job `broadcasts.fan-out`                             | a broadcast stands still; start the job again                  |
| log line `Telegram cannot deliver updates`                | the webhook fails                                              |
| database connections                                      | replicas times `DATABASE_POOL_MAX` comes near the server limit |
| disk and age of the last backup                           | the usual                                                      |

Logs are one JSON object per line on standard output, with the request id and the user id. Traces go to
`OTEL_EXPORTER_OTLP_ENDPOINT` when it is set. There is no metrics endpoint; take request metrics from the ingress.
