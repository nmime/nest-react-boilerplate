# Adding a feature

The example is notes. Follow its files: `libs/backend/notes`, `libs/common/contracts/src/notes.api.ts` and
`apps/web/src/notes`. Leave out the steps your feature does not need.

## 1. Contract

Create `libs/common/contracts/src/notes.api.ts`:

```ts
export const notesApi = {
  create: endpoint({
    method: 'POST',
    path: '/api/notes',
    access: 'user', // 'public', 'user' or a permission
    status: 201,
    summary: 'Write a note',
    body: noteContentSchema,
    response: noteSchema,
  }),
};
```

Paths are plural and in kebab-case. Dates use `isoDate`, lists use `pageQuery` and `page(item)`.
In `index.ts` of the same folder add the import, the `export *` line and the entry in `allEndpoints`.

A new permission goes into `permissions.ts`, together with the roles that hold it. A new problem code goes into
`problem.ts`; its title and detail go into the catalogs of `libs/backend/core`, and the apps show them as they come.

## 2. Backend library

Create `libs/backend/<name>` with four parts, copied from notes: `package.json` (change `name`), `tsconfig.json`,
`src/index.ts` and the files below. Then run `pnpm install`.

The entity:

```ts
export const Note = defineEntity({
  name: 'Note',
  tableName: 'notes',
  properties: {
    id: p.uuid().primary(),
    userId: () => p.manyToOne(User).mapToPk().fieldName('user_id').deleteRule('cascade'),
    title: p.text(),
    body: p.text(),
    ...timestamps,
  },
  indexes: [{ properties: ['userId', 'id'] }],
});
export type Note = InferEntity<typeof Note>;

export const notesEntities = [Note];
```

The service. Every query names the owner, so the note of somebody else looks like one that does not exist:

```ts
async get(userId: string, id: string): Promise<Note> {
  const note = await this.em.findOne(Note, { id, userId });
  if (!note) throw notFound();
  return note;
}
```

The controller. The compiler checks the input and the result against the contract:

```ts
@Route(notesApi.get)
get(@Input() { params }: InputOf<typeof notesApi.get>, @CurrentUser() user: Principal) {
  return this.notes.get(user.userId, params.id);
}
```

`Principal` needs `import type` (or `type` inside the braces); injected classes need a normal import.
A change that must be one transaction, or that enqueues a job, runs in `UnitOfWork.run` and uses the `em` it is given.

## 3. Register it

- `apps/backend/package.json`: `"@app/<name>": "workspace:*"` under `devDependencies`. If the library uses a new npm
  package, add that package under `dependencies`; the build tells you when one is missing.
- `apps/backend/src/features.ts`: the entities in `entities`, the module in `apiModules`. Job handlers and periodic tasks
  go into a module of their own in `workerModules`.

Run `pnpm install` again.

## 4. Migration

```bash
pnpm db:new AddNotes
pnpm db:migrate
```

`db:new` compares the entities with your migrated database and writes a file into
`libs/backend/database/src/migrations`. Read it before you apply it. The rules are in
[Deployment](deployment.md#migrations-and-rollback).

## 5. Page

- `apps/web/src/notes/notes-page.tsx`: export the page component. Data comes from the hooks of `@app/client`:

  ```tsx
  const notes = useApiInfiniteQuery(notesApi.list, { query: { search } });
  const remove = useApiMutation(notesApi.remove, { invalidates: [notesApi.list] });
  ```

- `apps/web/src/router.tsx`: a route under `account`. Filters live in the URL and are checked by the contract:

  ```tsx
  createRoute({
    ...inAccount,
    path: '/notes',
    validateSearch: searchOf(notesApi.list.schemas.query.pick({ search: true })),
    ...page(() => import('./notes/notes-page'), 'NotesPage'),
  }),
  ```

- `apps/web/src/navigation.ts`: an entry, if the page belongs into the main navigation.
- `apps/web/src/i18n/en.json` and `ru.json`: the texts. `t('notes.title')` accepts only keys that exist.
- Forms use `useZodForm` of `@app/client` with the request schema of the endpoint and the values that are saved now. A
  form that stays open after saving submits through `submitTo`, so text typed meanwhile survives. `useUnsavedChanges`
  asks before changes are lost.
- Set `silentError: true` on a mutation whose error the form shows itself with `FormError`; other errors appear as a toast.
  Load what is edited with `refetchOnMount: 'always'`, or the form starts from an old copy.

A page of the admin console is one entry in `pages` of `apps/admin/src/router.tsx`. Its `permission` guards the page and
hides the navigation entry. The api checks the permission in any case.

## 6. Tests

Write an integration spec for the behaviour of the api (`notes.int.spec.ts`) and a page spec for what people do
(`notes.spec.tsx`). See [Testing](testing.md).
