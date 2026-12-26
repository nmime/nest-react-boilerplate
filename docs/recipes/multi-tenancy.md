# Recipe: multi-tenancy

The template has no tenants. This page is for a product whose customers are organizations with their own members and data.
Build it in this order, and stop as soon as you have what you need.

## 1. Users stay global

One person has one account and may belong to several organizations. Do not put an organization on `users`.

- Tables: `organizations`, and `organization_members` with `organization_id`, `user_id` and a role inside the organization.
- The active organization belongs to the session: a nullable `active_organization_id` on `sessions`. Join it with the
  membership in `SessionsService.resolve`, and add the organization and the member role to `Principal` in
  `libs/backend/core/src/principal.ts`. Then one query still answers everything a request needs.
- The organization of a request comes only from the session, or from another verified credential such as an API key.
  Never from a body, a query or a header.

## 2. The column and the filter

- Every table with customer data gets `organization_id uuid not null`. It comes first in every index and unique key.
- Every query names it, as an explicit argument, the way notes name `userId` today:

  ```ts
  list(organizationId: string, query: ListQuery) {
    return this.em.find(Project, { organizationId, ... });
  }
  ```

- Jobs carry `organizationId` in their payload. A periodic task that works for all organizations handles one at a time.
- For each endpoint test that a member of organization A gets a 404 for a row of organization B.

Most products can stop here.

## 3. Row level security, as a second wall

Add it only when customers share a database and a forgotten filter would be a serious incident. It does not replace the
explicit filter.

- MikroORM supports it: `policies` and `rowLevelSecurity: 'force'` on an entity, and `em.setSessionContext({ variables })`, which
  sets the variables for the transaction. Try it with your connection pooler first: settings that outlive a transaction leak
  between clients of a transaction pooler.
- Use two database logins. The one for requests must not have `BYPASSRLS`. A second one has it, for sign-in, migrations and
  claiming jobs. Do not switch roles inside one login, because then every session can switch.
- Refuse to start in production without the second URL, and check in `/ready` that the login for requests cannot bypass
  the policies.
- In the worker, claim jobs with the second login, then run each job in the scope of its organization.
- Add one test on the catalogue of PostgreSQL: every table with an `organization_id` column has `relforcerowsecurity` and a
  policy.

## What row level security costs

- A missing scope gives an empty result, not an error. Such mistakes are hard to notice.
- Every plain read becomes a transaction with an extra statement.
- PostgreSQL may not use an index for some conditions under a policy, among them `ilike` and `jsonb ->>`. Lists with a search can
  become slow; a stored generated column with a plain comparison helps.

## Mistakes to avoid

- An organization id that the client sends at registration.
- One account per organization for the same person.
- A default organization that holds everything without an owner. It breaks foreign keys and hides missing scopes.
- Policies in the database before the code sets the scope.
