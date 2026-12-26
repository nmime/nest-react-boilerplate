# Jobs and messages

## Jobs

A job is a row in the `jobs` table, written in the same transaction as the change that needs it. If the change rolls back,
there is no job; if it commits, the job will run. The worker process runs them.

Define a job, enqueue it, handle it:

```ts
export const resizeJob = defineJob({
  name: 'images.resize', // stored with every job; do not rename it later
  schema: z.object({ imageId: idSchema }),
  maxAttempts: 8, // default
  timeoutMs: 30_000, // default
});

await this.unitOfWork.run(async (em) => {
  em.create(Image, { id: imageId, userId });
  await this.jobs.enqueue(em, resizeJob, { imageId }, { key: imageId });
});

@Injectable()
export class ResizeHandler extends JobHandler<typeof resizeJob> {
  readonly job = resizeJob;
  async handle({ imageId }: z.output<typeof resizeJob.schema>, { signal }: JobContext) {}
}
```

The module that enqueues imports `JobsModule` and injects `JobQueue`. The handler is a provider of a `XxxWorkerModule` that is
listed in `workerModules` of `apps/backend/src/features.ts`. `libs/backend/broadcasts` is a complete example.

Rules:

- **A handler may run twice.** A worker can die after the work and before it reports success. Make a second run harmless.
- `enqueue` throws outside a transaction. With a `key`, only one unfinished job per name and key exists; a second
  `enqueue` returns `false`.
- Keep payloads small: ids, not documents. Jobs from the previous release still wait during a deployment, so accept their
  shape.
- An error means another try after 5 s, 10 s, 20 s and so on, up to an hour. After `maxAttempts` the job is dead.
- `throw new RetryLater(ms)` runs again later without counting an attempt. `throw new PermanentFailure(text)` makes the job
  dead at once. `onDead` is called before a job is marked dead.
- Pass `signal` to slow calls. It aborts on timeout, on shutdown and when another worker has taken the job over.
- Injected services and `EntityManager` work as in a request. `handle` is not in a transaction; open one with `UnitOfWork.run`.

A worker holds a job by a lease of 60 seconds that it renews. The jobs of a dead worker go back to the queue when the
lease ends. Any number of workers may run; each handles `JOBS_CONCURRENCY` jobs at a time.

Finished jobs are deleted after 7 days. Dead jobs stay. The Jobs page of the admin console lists them with their last error,
and an owner can start them again. Payloads are not shown, because they may hold addresses.

## Periodic work

Extend `PeriodicTask` from `@app/core`, set `name` and `everyMs`, write `run(signal)`, and make it a provider of a worker
module. Runs never overlap in one process, but every replica runs the task. Use `Redis.withLock` when only one may.
There is no calendar schedule.

## Sending e-mail

```ts
await this.notifications.email(em, user.email, 'reset-password', { displayName, url }, user.locale);
```

`NotificationSender` comes from `NotificationsModule`. It checks the data and leaves a job; the worker renders and sends.
In development every mail lands in Mailpit at <http://localhost:58025>.

A refused address makes the job dead at once. Other SMTP errors are tried again. Links are removed from the job as soon
as it ends, so a dead e-mail with a link cannot be started again; the person asks for a new one.

To add an e-mail about an account, in `libs/backend/notifications/src`:

1. `templates.ts`: an entry in `emailTemplates` with the data it needs: `person` for a name, `link` for a name and a button.
   With `person`, also add the name next to `password-changed` in `renderEmail`.
2. `i18n/en.json` and `ru.json`: `<name>.subject`, `<name>.text`, `<name>.note` and, with a button, `<name>.action`.

## Sending Telegram messages

`NotificationSender.telegram(em, chatId, template, data, locale)` works the same way. The chat id of a person is the
`subject` of their Telegram identity. Templates are in `telegramTemplates`; the only one at the start is `broadcast`.

The worker keeps to about 30 messages a second, and one a second per chat. When Telegram asks to wait, the job waits
without losing an attempt. A blocked bot or an unknown chat is final.

## Broadcasts

An administrator writes a draft in the admin console, picks channels and a language, and sends it. One job walks through
all accounts and creates one delivery job per account and channel, spread over time at 25 a second, so that other mail
does not wait behind them.

- Only confirmed e-mail addresses and linked Telegram accounts of active accounts are reached.
- A delivery that cannot arrive counts as failed; it is not a dead job.
- Stopping removes the waiting deliveries. What is out stays out, and a stopped broadcast cannot continue.
- If the first job itself is dead, the broadcast stays in "sending". Start that job again on the Jobs page, or stop the
  broadcast.

## The bot

Commands and answers are in `libs/backend/telegram/src/handlers.ts`, texts in its `i18n` folder. A new command is a name in
`commands`, its function in `run`, and the text `commands.<name>`. The bot tells Telegram about commands, the menu button and
the webhook by itself and repeats that only after a change. It answers in private chats only.
