# Testing

| Kind        | Files           | Needs                | Run for one project                     | Run all         |
| ----------- | --------------- | -------------------- | --------------------------------------- | --------------- |
| Unit        | `x.spec.ts(x)`  | nothing              | `pnpm --filter @app/core run test`      | `pnpm test`     |
| Integration | `x.int.spec.ts` | PostgreSQL and Redis | `pnpm --filter @app/notes run test:int` | `pnpm test:int` |
| Browser     | `apps/e2e/src`  | a running stack      | -                                       | `pnpm test:e2e` |

Specs sit beside the file they test. One file or one case:

```bash
pnpm --filter @app/core exec vitest run src/periodic.spec.ts
pnpm --filter @app/core exec vitest run src/periodic.spec.ts -t "name of the case"
```

## Integration specs

They start containers when no servers are given. The services of `pnpm infra:up` are faster:

```bash
export TEST_DATABASE_URL=postgresql://app:app@localhost:55432/app
export TEST_REDIS_URL=redis://localhost:56379
pnpm --filter @app/notes run test:int
```

Your development data is safe. The migrations run once into a template database, each spec file gets its own copy of it,
and the copies are dropped at the end. Redis is shared, so use keys and addresses that no other test uses.

A spec of an endpoint talks to the api over HTTP, with the same guard, filters and limits as in production:

```ts
database = await createTestDatabase({ entities });
app = await createTestApp(
  { imports: [DatabaseModule.forRoot({ entities }), NotesModule] },
  { principal: () => user }, // who sends the requests
);
const answer = await app.inject({ method: 'POST', url: '/api/notes', payload: { title: 'Milk' } });
```

`database.clear()` empties the tables between cases. `database.schemaDiff()` must be empty: it proves that the migrations
and the entities agree. The whole file is `libs/backend/notes/src/notes.int.spec.ts`.

What to cover: the normal case, a request that must be refused, and that nobody reaches the data of somebody else. Do not mock
`EntityManager`.

## Pages

Page specs start the whole app at an address and replace only the network. The answers are typed by the contracts:

```tsx
stubApi()
  .on(meApi.get, () => ada)
  .on(notesApi.list, () => ({ items: [note(1)], nextCursor: null }));
const { user, address } = await renderApp('/notes');
expect(await screen.findByRole('link', { name: 'Note 1' })).toBeVisible();
```

Find elements by role and name, as a person does. The API stub is `@app/client/testing`; `src/testing`
of each app adds `renderApp`.

## Browser tests

Playwright runs against whatever `E2E_BASE_URL` names; the default is the stack of `pnpm dev`. To test the images as CI
does, stop the development services first, because the ports are the same:

```bash
pnpm infra:down
docker compose -f compose.yaml -f compose.e2e.yaml up --build --detach --wait
E2E_BASE_URL=http://127.0.0.1:8080 pnpm test:e2e
docker compose -f compose.yaml -f compose.e2e.yaml down --volumes
```

The first run needs a browser: `pnpm --filter @app/e2e exec playwright install chromium`.

## In CI

A pull request runs lint, types and tests of the affected projects; `main` runs all. Every run builds both images, starts
them, checks the headers with `deploy/docker/smoke.sh` and runs the browser tests; the report keeps a screenshot of
every page. Another job starts `pnpm dev` on an empty machine and walks through the main journeys. The job `CI status summary` is green
only when every other job is; make it the required check of the branch.
